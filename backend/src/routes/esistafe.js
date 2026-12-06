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
import { apiGatewayResponse } from '../jobs/esistafeGatewayResponseJob.js';
import esistafeGatewayService, {
    getDefaultDeductionCode,
    resolveDeductionCode,
    getDefaultTransactionCode,
    formatMonthYear,
    computeDefaultFixationPeriod,
    generateBankReference,
    generateTokenBankReference,
    resolveNextBankReference,
    buildNuitFixationItemPayload,
    buildTokenFixationItemPayload,
    buildApiGatewayRequestPayload,
    buildApiGatewayResponsePayload,
    serializeKuyakanaRequestEntity,
    submitFixationRequest,
    queryFixationResponses,
    buildBatchCsv,
    testConnection
} from '../services/esistafeGatewayService.js';
import {
    DEFAULT_PAYROLL_CREDIT_CONFIG,
    calculatePayrollCreditTerms
} from '../services/lifeInsuranceTable.js';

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
        deductionCode: resolveDeductionCode(cfg.deductionCode),
        referencePrefix: cfg.referencePrefix || 'MCR',
        transactionCode: cfg.transactionCode || getDefaultTransactionCode(),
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
                deductionCode: deductionCode !== undefined
                    ? resolveDeductionCode(deductionCode)
                    : resolveDeductionCode(current.deductionCode),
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
        if (status === 'pending' || status === 'PENDENTE') {
            filter.fixationStatus = { $in: [null, '', 'PENDENTE'] };
            filter.operatingType = { $ne: 'D' };
        } else if (status === 'fixed' || status === '100') {
            filter.fixationStatus = '100';
            filter.operatingType = { $ne: 'D' };
        } else if (status === 'CANCELADO' || status === 'cancelled') {
            filter.$or = [
                { operatingType: 'D' },
                { fixationStatus: 'CANCELADO' }
            ];
        } else if (status === 'REJEITADO') {
            filter.fixationStatus = { $nin: [null, '', 'PENDENTE', '100', 'CANCELADO'] };
            filter.operatingType = { $ne: 'D' };
        } else if (status === 'error') {
            filter.fixationStatus = { $nin: [null, '', 'PENDENTE', '100'] };
        }
        if (search && String(search).trim()) {
            const safeRegex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            const searchOr = [
                { employeeNuit: safeRegex },
                { employeeName: safeRegex },
                { bankReference: safeRegex },
                { businessCode: safeRegex }
            ];
            if (filter.$or) {
                filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
                delete filter.$or;
            } else {
                filter.$or = searchOr;
            }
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

// Helper: extrair dados de payload tanto em formato plano (admin-web) quanto no formato Kuyakana ApiGatewayRequestPayload
const extractFixationInputFromBody = (body = {}) => {
    if (Array.isArray(body?.payload) && body.payload.length > 0) {
        const first = body.payload[0] || {};
        return {
            isKuyakanaEnvelope: true,
            transactionCode: body.transactionCode,
            creditId: body.creditId || body.creditRequestId || first.creditId || first.creditRequestId,
            employeeNuit: first.employeeNuit || first.nuit || body.employeeNuit,
            employeeName: body.employeeName || first.employeeName,
            employeeToken: first.token || first.employeeToken || body.employeeToken || body.token,
            organicCode: first.organicCode || body.organicCode,
            organicDescription: body.organicDescription || first.organicDescription,
            discountValue: first.discountValue ?? body.discountValue,
            startDate: first.startDate || body.startDate,
            endDate: first.endDate || body.endDate,
            deductionCode: first.deductionCode || body.deductionCode,
            bankReference: first.bankReference || body.bankReference,
            operatingType: first.operatingType || body.operatingType || 'C',
            remarks: body.remarks || first.remarks
        };
    }
    return {
        isKuyakanaEnvelope: false,
        transactionCode: body.transactionCode,
        creditId: body.creditId || body.creditRequestId,
        employeeNuit: body.employeeNuit || body.nuit,
        employeeName: body.employeeName,
        employeeToken: body.employeeToken || body.token,
        organicCode: body.organicCode,
        organicDescription: body.organicDescription,
        discountValue: body.discountValue,
        startDate: body.startDate,
        endDate: body.endDate,
        deductionCode: body.deductionCode,
        bankReference: body.bankReference,
        operatingType: body.operatingType || 'C',
        remarks: body.remarks
    };
};

// @route   GET /api/esistafe/fixations/bank-reference/:bankReference
// @desc    Validar unicidade e gerar próxima referência bancária sequencial (equivalente Kuyakana credit-bank-reference)
// @access  Private (Premium)
router.get('/fixations/bank-reference/:bankReference', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const candidate = String(req.params.bankReference || '').trim();
        if (candidate.length < 3) {
            return res.status(400).json({ success: false, message: 'Referência Bancária Inválida.' });
        }
        const existing = await DiscountFixationRequest.find({
            institution: instId,
            bankReference: new RegExp(`^${candidate.slice(0, -3).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
        }).select('bankReference').lean();

        const nextRef = resolveNextBankReference(candidate, existing.map((e) => e.bankReference));
        res.json({ bankReference: nextRef });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message || 'Erro ao gerar referência bancária.' });
    }
});

// @route   POST /api/esistafe/fixations/build-payload
// @desc    Organizar e validar o payload exacto no formato Kuyakana (NUIT ou Token) pronto para a API Gateway e-SISTAFE
// @access  Private (Premium)
router.post('/fixations/build-payload', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const institution = await Institution.findById(instId).lean();
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }

        const cfg = institution.settings?.esistafeConfig || {};
        const input = extractFixationInputFromBody(req.body || {});
        let creditDoc = null;
        let clientDoc = null;

        if (input.creditId) {
            creditDoc = await Credit.findOne({ _id: input.creditId, institution: instId }).populate('client').lean();
            if (!creditDoc) {
                return res.status(404).json({ success: false, message: 'Crédito não encontrado nesta instituição.' });
            }
            clientDoc = creditDoc.client || null;
        }

        const now = new Date();
        const defaultPeriod = computeDefaultFixationPeriod(creditDoc?.term || 1, now);
        const formattedStart = formatMonthYear(input.startDate || defaultPeriod.startDate);
        const formattedEnd = formatMonthYear(input.endDate || defaultPeriod.endDate);
        const usedDeductionCode = resolveDeductionCode(input.deductionCode, cfg);
        const txCode = String(input.transactionCode || cfg.transactionCode || getDefaultTransactionCode()).trim();
        const resolvedToken = String(input.employeeToken || '').trim();
        const resolvedNuit = String(input.employeeNuit || clientDoc?.publicEmployee?.nuit || clientDoc?.nuit || '').trim();
        const resolvedOrganic = String(input.organicCode || clientDoc?.publicEmployee?.organicCode || '').trim();
        const resolvedDiscount = input.discountValue ?? creditDoc?.monthlyPayment ?? creditDoc?.installmentAmount;

        let finalBankReference = input.bankReference ? String(input.bankReference).trim() : '';
        if (resolvedToken) {
            if (!finalBankReference) {
                finalBankReference = generateTokenBankReference(
                    cfg.referencePrefix || 'MCR',
                    resolvedNuit || String(creditDoc?.loanNumber || Date.now()).slice(-9),
                    formattedEnd,
                    usedDeductionCode
                );
            } else if (req.body?.composeTokenBankReference) {
                finalBankReference = generateTokenBankReference(
                    cfg.referencePrefix || 'MCR',
                    finalBankReference,
                    formattedEnd,
                    usedDeductionCode
                );
            }
        } else {
            const existing = await DiscountFixationRequest.find({
                institution: instId,
                ...(resolvedNuit ? { employeeNuit: resolvedNuit } : {})
            }).select('bankReference').lean();

            if (!finalBankReference) {
                finalBankReference = generateBankReference(
                    cfg.referencePrefix || 'MCR',
                    resolvedNuit,
                    existing.map((e) => e.bankReference),
                    'CR',
                    now
                );
            } else {
                finalBankReference = resolveNextBankReference(
                    finalBankReference,
                    existing.map((e) => e.bankReference)
                );
            }
        }

        const item = resolvedToken
            ? buildTokenFixationItemPayload({
                deductionCode: usedDeductionCode,
                token: resolvedToken,
                startDate: formattedStart,
                endDate: formattedEnd,
                bankReference: finalBankReference,
                operatingType: input.operatingType || 'C',
                discountValue: resolvedDiscount
            }, cfg)
            : buildNuitFixationItemPayload({
                bankReference: finalBankReference,
                startDate: formattedStart,
                endDate: formattedEnd,
                employeeNuit: resolvedNuit,
                organicCode: resolvedOrganic,
                discountValue: resolvedDiscount,
                operatingType: input.operatingType || 'C',
                deductionCode: usedDeductionCode
            }, cfg);

        const gatewayPayload = buildApiGatewayRequestPayload({
            transactionCode: txCode,
            payload: [item]
        }, cfg);

        res.json({
            success: true,
            mode: resolvedToken ? 'token' : 'nuit',
            data: gatewayPayload
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message || 'Erro ao montar payload de fixação e-SISTAFE.'
        });
    }
});

// @route   POST /api/esistafe/fixations/token-discount-fixation-request
// @desc    Submeter solicitação de fixação de desconto por TOKEN no formato exacto Kuyakana
// @access  Private (Owner / Manager / Admin / Financial / Analyst - Premium)
router.post(
    '/fixations/token-discount-fixation-request',
    authorize('owner', 'manager', 'admin', 'financial', 'analyst', 'super_admin'),
    auditAction('DiscountFixationRequest', 'create_token_fixation', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            if (!institution) {
                return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
            }

            const cfg = institution.settings?.esistafeConfig || {};
            const rawItems = Array.isArray(req.body?.payload) ? req.body.payload : [req.body];
            const tokenItems = rawItems.map((item) => buildTokenFixationItemPayload(item, cfg));

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: req.body?.transactionCode || cfg.transactionCode || '001',
                payload: tokenItems
            });

            if (req.body?.persist === true) {
                const first = gatewayResult.payload[0] || tokenItems[0];
                await DiscountFixationRequest.create({
                    institution: instId,
                    credit: req.body?.creditId || req.body?.creditRequestId || null,
                    createdBy: req.user._id,
                    employeeToken: tokenItems[0].token,
                    transactionCode: gatewayResult.transactionCode,
                    businessCode: gatewayResult.businessCode,
                    bankReference: first.bankReference,
                    deductionCode: first.deductionCode,
                    discountValue: Number(first.discountValue),
                    startDate: first.startDate,
                    endDate: first.endDate,
                    operatingType: first.operatingType,
                    statusCode: gatewayResult.statusCode || '200',
                    fixationStatus: null,
                    remarks: String(req.body?.remarks || 'Criação do pedido de fixação por token').trim(),
                    requestType: 'TOKEN',
                    recordStatus: 'ACTIVE',
                    gatewayMode: gatewayResult.mode,
                    rawRequestPayload: gatewayResult.requestPayload,
                    rawResponsePayload: gatewayResult.raw
                });
            }

            res.json(gatewayResult.raw);
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao submeter fixação por token ao e-SISTAFE.'
            });
        }
    }
);

// @route   POST /api/esistafe/fixations
// @desc    Submeter novo pedido de fixação de desconto (C) na API Gateway do e-SISTAFE (payload exacto Kuyakana)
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
                transactionCode,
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
                operatingType,
                remarks
            } = extractFixationInputFromBody(req.body || {});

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
                organicCode || clientDoc?.publicEmployee?.organicCode || (creditDoc ? '0000' : '')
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

            const rawDiscount = discountValue ?? creditDoc?.monthlyPayment ?? creditDoc?.installmentAmount ?? 0;
            const numericDiscount = Number(rawDiscount);
            if (!numericDiscount || numericDiscount <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'O valor mensal de retenção (discountValue) deve ser superior a 0 MT.'
                });
            }

            const now = new Date();
            const defaultPeriod = computeDefaultFixationPeriod(creditDoc?.term || 1, now);
            const formattedStart = formatMonthYear(startDate || defaultPeriod.startDate);
            const formattedEnd = formatMonthYear(endDate || defaultPeriod.endDate);
            const usedDeductionCode = resolveDeductionCode(deductionCode, cfg);
            const txCode = String(transactionCode || cfg.transactionCode || getDefaultTransactionCode()).trim();
            const opType = String(operatingType || 'C').trim().toUpperCase();

            let finalBankReference = bankReference ? String(bankReference).trim() : '';
            if (!finalBankReference) {
                if (resolvedToken) {
                    finalBankReference = generateTokenBankReference(
                        cfg.referencePrefix || 'MCR',
                        resolvedNuit || String(Date.now()).slice(-9),
                        formattedEnd,
                        usedDeductionCode
                    );
                } else {
                    const existing = await DiscountFixationRequest.find({
                        institution: instId,
                        ...(resolvedNuit ? { employeeNuit: resolvedNuit } : {})
                    }).select('bankReference').lean();

                    finalBankReference = generateBankReference(
                        cfg.referencePrefix || 'MCR',
                        resolvedNuit,
                        existing.map((e) => e.bankReference),
                        'CR',
                        now
                    );
                }
            }

            const payloadItem = resolvedToken
                ? buildTokenFixationItemPayload({
                    deductionCode: usedDeductionCode,
                    token: resolvedToken,
                    startDate: formattedStart,
                    endDate: formattedEnd,
                    bankReference: finalBankReference,
                    operatingType: opType,
                    discountValue: rawDiscount
                }, cfg)
                : buildNuitFixationItemPayload({
                    bankReference: finalBankReference,
                    startDate: formattedStart,
                    endDate: formattedEnd,
                    employeeNuit: resolvedNuit,
                    organicCode: resolvedOrganic,
                    discountValue: rawDiscount,
                    operatingType: opType,
                    deductionCode: usedDeductionCode
                }, cfg);

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: txCode,
                payload: [payloadItem]
            });

            const returnedItem = gatewayResult.payload?.[0] || payloadItem;

            const fixationDoc = await DiscountFixationRequest.create({
                institution: instId,
                credit: creditDoc?._id || null,
                client: clientDoc?._id || null,
                createdBy: req.user._id,
                employeeNuit: resolvedNuit,
                employeeName: employeeName || clientDoc?.name || '',
                employeeToken: resolvedToken,
                organicCode: resolvedToken ? '' : resolvedOrganic,
                organicDescription: organicDescription || clientDoc?.publicEmployee?.organicDescription || '',
                transactionCode: gatewayResult.transactionCode || txCode,
                businessCode: gatewayResult.businessCode,
                bankReference: returnedItem.bankReference || finalBankReference,
                deductionCode: returnedItem.deductionCode || usedDeductionCode,
                discountValue: Number(returnedItem.discountValue || numericDiscount),
                startDate: returnedItem.startDate || formattedStart,
                endDate: returnedItem.endDate || formattedEnd,
                operatingType: returnedItem.operatingType || opType,
                statusCode: gatewayResult.statusCode || '200',
                fixationStatus: null,
                remarks: remarks || 'Criação do pedido de fixação',
                requestType: resolvedToken ? 'TOKEN' : 'CREDIT',
                recordStatus: 'ACTIVE',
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
                data: fixationDoc,
                gatewayPayload: gatewayResult.requestPayload,
                gatewayResponse: gatewayResult.raw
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
// @desc    Consultar respostas pendentes por businessCodes na API Gateway e-SISTAFE (formato exacto Kuyakana)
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
            businessCode: { $nin: [null, ''] },
            recordStatus: { $ne: 'INACTIVE' }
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
            // Regra Kuyakana: só actualiza se o API Gateway devolveu status de fixação efectivamente processado
            if (!item.fixationStatus) continue;

            doc.fixationStatus = item.fixationStatus;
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
                results: gatewayResp.results,
                gatewayRequest: gatewayResp.requestPayload,
                gatewayResponse: gatewayResp.raw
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
// @desc    Reprocessar pedido de fixação que retornou erro do e-SISTAFE (exacto Kuyakana)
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

            let creditTerm = null;
            if (original.credit) {
                const creditDoc = await Credit.findOne({ _id: original.credit, institution: instId }).select('term').lean();
                if (creditDoc?.term) creditTerm = creditDoc.term;
            }
            const defaultPeriod = creditTerm ? computeDefaultFixationPeriod(creditTerm, now) : null;

            const nextStart = formatMonthYear(req.body?.startDate || defaultPeriod?.startDate || original.startDate || now);
            const nextEnd = formatMonthYear(req.body?.endDate || defaultPeriod?.endDate || original.endDate);
            const nextDiscount = Number(req.body?.discountValue || original.discountValue);

            const payloadItem = original.employeeToken
                ? buildTokenFixationItemPayload({
                    deductionCode: resolveDeductionCode(original.deductionCode, cfg),
                    token: original.employeeToken,
                    startDate: nextStart,
                    endDate: nextEnd,
                    bankReference: original.bankReference,
                    operatingType: original.operatingType,
                    discountValue: nextDiscount
                }, cfg)
                : buildNuitFixationItemPayload({
                    bankReference: original.bankReference,
                    startDate: nextStart,
                    endDate: nextEnd,
                    employeeNuit: original.employeeNuit,
                    organicCode: original.organicCode,
                    discountValue: nextDiscount,
                    operatingType: original.operatingType,
                    deductionCode: resolveDeductionCode(original.deductionCode, cfg)
                }, cfg);

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: txCode,
                payload: [payloadItem]
            });

            original.reprocessed = true;
            await original.save();

            const returnedItem = gatewayResult.payload?.[0] || payloadItem;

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
                bankReference: returnedItem.bankReference || original.bankReference,
                deductionCode: returnedItem.deductionCode || original.deductionCode,
                discountValue: Number(returnedItem.discountValue || nextDiscount),
                startDate: returnedItem.startDate || nextStart,
                endDate: returnedItem.endDate || nextEnd,
                operatingType: returnedItem.operatingType || original.operatingType,
                statusCode: gatewayResult.statusCode || '200',
                fixationStatus: null,
                remarks: 'Reprocesso do pedido de fixação',
                requestType: original.requestType || (original.employeeToken ? 'TOKEN' : 'CREDIT'),
                recordStatus: 'ACTIVE',
                gatewayMode: gatewayResult.mode,
                rawRequestPayload: gatewayResult.requestPayload,
                rawResponsePayload: gatewayResult.raw
            });

            res.status(201).json({
                success: true,
                message: 'Pedido reprocessado e reenviado ao e-SISTAFE com sucesso.',
                data: reprocessedDoc,
                gatewayPayload: gatewayResult.requestPayload,
                gatewayResponse: gatewayResult.raw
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

            const payloadItem = current.employeeToken
                ? buildTokenFixationItemPayload({
                    deductionCode: resolveDeductionCode(current.deductionCode, cfg),
                    token: current.employeeToken,
                    startDate: nextStart,
                    endDate: nextEnd,
                    bankReference: current.bankReference,
                    operatingType: 'U',
                    discountValue: nextValue
                }, cfg)
                : buildNuitFixationItemPayload({
                    bankReference: current.bankReference,
                    startDate: nextStart,
                    endDate: nextEnd,
                    employeeNuit: current.employeeNuit,
                    organicCode: current.organicCode,
                    discountValue: nextValue,
                    operatingType: 'U',
                    deductionCode: resolveDeductionCode(current.deductionCode, cfg)
                }, cfg);

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: txCode,
                payload: [payloadItem]
            });

            current.recordStatus = 'INACTIVE';
            await current.save();

            const returnedItem = gatewayResult.payload?.[0] || payloadItem;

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
                bankReference: returnedItem.bankReference || current.bankReference,
                deductionCode: returnedItem.deductionCode || current.deductionCode,
                discountValue: Number(returnedItem.discountValue || nextValue),
                startDate: returnedItem.startDate || nextStart,
                endDate: returnedItem.endDate || nextEnd,
                operatingType: 'U',
                statusCode: gatewayResult.statusCode || '200',
                fixationStatus: null,
                remarks: String(req.body?.remarks || 'Alteração do valor/período de desconto').trim(),
                requestType: current.requestType || (current.employeeToken ? 'TOKEN' : 'CREDIT'),
                recordStatus: 'ACTIVE',
                gatewayMode: gatewayResult.mode,
                rawRequestPayload: gatewayResult.requestPayload,
                rawResponsePayload: gatewayResult.raw
            });

            res.json({
                success: true,
                message: 'Alteração (U) enviada à API Gateway e-SISTAFE.',
                data: updatedHistoryDoc,
                gatewayPayload: gatewayResult.requestPayload,
                gatewayResponse: gatewayResult.raw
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

            const payloadItem = current.employeeToken
                ? buildTokenFixationItemPayload({
                    deductionCode: resolveDeductionCode(current.deductionCode, cfg),
                    token: current.employeeToken,
                    startDate: current.startDate,
                    endDate: current.endDate,
                    bankReference: current.bankReference,
                    operatingType: 'D',
                    discountValue: current.discountValue
                }, cfg)
                : buildNuitFixationItemPayload({
                    bankReference: current.bankReference,
                    startDate: current.startDate,
                    endDate: current.endDate,
                    employeeNuit: current.employeeNuit,
                    organicCode: current.organicCode,
                    discountValue: current.discountValue,
                    operatingType: 'D',
                    deductionCode: resolveDeductionCode(current.deductionCode, cfg)
                }, cfg);

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: txCode,
                payload: [payloadItem]
            });

            current.recordStatus = 'INACTIVE';
            await current.save();

            const returnedItem = gatewayResult.payload?.[0] || payloadItem;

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
                bankReference: returnedItem.bankReference || current.bankReference,
                deductionCode: returnedItem.deductionCode || current.deductionCode,
                discountValue: Number(returnedItem.discountValue || current.discountValue),
                startDate: returnedItem.startDate || current.startDate,
                endDate: returnedItem.endDate || current.endDate,
                operatingType: 'D',
                statusCode: gatewayResult.statusCode || '200',
                fixationStatus: null,
                remarks: String(req.body?.remarks || 'Cancelamento de retenção na fonte').trim(),
                requestType: current.requestType || (current.employeeToken ? 'TOKEN' : 'CREDIT'),
                recordStatus: 'ACTIVE',
                gatewayMode: gatewayResult.mode,
                rawRequestPayload: gatewayResult.requestPayload,
                rawResponsePayload: gatewayResult.raw
            });

            res.json({
                success: true,
                message: 'Cancelamento (D) submetido à API Gateway e-SISTAFE.',
                data: cancelledHistoryDoc,
                gatewayPayload: gatewayResult.requestPayload,
                gatewayResponse: gatewayResult.raw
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
        const deductionCode = resolveDeductionCode(institution?.settings?.esistafeConfig?.deductionCode);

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

// =========================================================================
// SERVIÇOS DE RETENÇÃO NA FONTE (ADOPTADOS DO MICROCRÉDITO-TQM)
// Solicitação de Crédito, Situação Financeira, Solicitar Fixação,
// Gestão de Fixações, Conceder Crédito e Relatório de Fixações
// =========================================================================

const computeAge = (birthDate) => {
    if (!birthDate) return 30;
    const d = new Date(birthDate);
    if (Number.isNaN(d.getTime())) return 30;
    const today = new Date();
    let age = today.getFullYear() - d.getFullYear();
    const m = today.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--;
    return age;
};

const serializeClientEmployee = (u) => ({
    _id: u._id,
    id: String(u._id),
    name: u.name,
    fullName: u.name,
    nuit: u.publicEmployee?.nuit || u.nuit || '',
    phone: u.phone || '',
    email: u.email || '',
    birthDate: u.dateOfBirth || null,
    age: computeAge(u.dateOfBirth),
    organicCode: u.publicEmployee?.organicCode || '',
    organicDescription: u.publicEmployee?.organicDescription || u.professionalInfo?.employerName || '',
    netSalary: Number(u.publicEmployee?.netSalary || u.professionalInfo?.monthlyIncome || 0),
    isVerified: Boolean(u.isVerified),
    isBlocked: Boolean(u.isBlocked),
    createdAt: u.createdAt
});

const getPayrollConfigForInstitution = (institution) => {
    const custom = institution?.settings?.esistafeCreditConfig || {};
    return {
        creditMinValue: Number(custom.creditMinValue) || DEFAULT_PAYROLL_CREDIT_CONFIG.creditMinValue,
        creditMaxValue: Number(custom.creditMaxValue) || DEFAULT_PAYROLL_CREDIT_CONFIG.creditMaxValue,
        installmentsMinLimit: Number(custom.installmentsMinLimit) || DEFAULT_PAYROLL_CREDIT_CONFIG.installmentsMinLimit,
        installmentsMaxLimit: Number(custom.installmentsMaxLimit) || DEFAULT_PAYROLL_CREDIT_CONFIG.installmentsMaxLimit,
        monthlyInterestRate: Number(custom.monthlyInterestRate) || DEFAULT_PAYROLL_CREDIT_CONFIG.monthlyInterestRate,
        annualInterestRate: Number(custom.annualInterestRate) || DEFAULT_PAYROLL_CREDIT_CONFIG.annualInterestRate,
        administrativeCosts: custom.administrativeCosts !== undefined
            ? Number(custom.administrativeCosts)
            : DEFAULT_PAYROLL_CREDIT_CONFIG.administrativeCosts,
    };
};

// @route   GET /api/esistafe/credit-config
// @desc    Consultar configurações de crédito para retenção na fonte
router.get('/credit-config', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const institution = instId ? await Institution.findById(instId).lean() : null;
        res.json({
            success: true,
            data: getPayrollConfigForInstitution(institution)
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/esistafe/employees
// @desc    Listar clientes/funcionários públicos da instituição com NUIT
router.get('/employees', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const { search } = req.query;
        const filter = {
            institution: instId,
            role: 'client'
        };
        if (search && String(search).trim()) {
            const safeRegex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            filter.$or = [
                { name: safeRegex },
                { nuit: safeRegex },
                { 'publicEmployee.nuit': safeRegex },
                { phone: safeRegex }
            ];
        }
        const users = await User.find(filter).sort({ createdAt: -1 }).limit(100).lean();
        res.json({
            success: true,
            data: users.map(serializeClientEmployee)
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/esistafe/employees/:nuit
// @desc    Pesquisar cooperativista / cliente pelo NUIT (9 dígitos)
router.get('/employees/:nuit', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const nuit = String(req.params.nuit || '').trim();
        if (!/^\d{9}$/.test(nuit)) {
            return res.status(400).json({ success: false, message: 'Introduza um NUIT válido com 9 dígitos.' });
        }

        const client = await User.findOne({
            institution: instId,
            role: 'client',
            $or: [{ 'publicEmployee.nuit': nuit }, { nuit }]
        }).lean();

        if (!client) {
            return res.status(404).json({
                success: false,
                message: `Nenhum cliente/funcionário público encontrado com o NUIT ${nuit} nesta instituição.`
            });
        }

        res.json({
            success: true,
            data: serializeClientEmployee(client)
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/esistafe/credits/simulate
// @desc    Simular crédito com retenção na fonte (taxa mensal, seguro de vida, custos admin, regra 1/3)
router.post('/credits/simulate', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const institution = instId ? await Institution.findById(instId).lean() : null;
        const cfg = getPayrollConfigForInstitution(institution);
        const { requestedAmount, installments, netSalary, age } = req.body || {};

        const result = calculatePayrollCreditTerms({
            requestedAmount: Number(requestedAmount),
            installments: Number(installments),
            netSalary: Number(netSalary),
            age: Number(age) || 30,
            config: cfg
        });

        res.json({ success: true, data: result });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
});

// @route   POST /api/esistafe/credits/request
// @desc    Registar solicitação de crédito com retenção na fonte (e-SISTAFE)
router.post(
    '/credits/request',
    authorize('owner', 'manager', 'admin', 'financial', 'analyst', 'agent', 'representative', 'supervisor', 'super_admin'),
    auditAction('Credit', 'create_esistafe_credit', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).lean();
            if (!institution) {
                return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
            }

            const cfg = getPayrollConfigForInstitution(institution);
            const {
                nuit,
                clientId,
                requestedAmount,
                installments,
                netSalary,
                purposeType,
                organicCode,
                organicDescription
            } = req.body || {};

            const cleanNuit = String(nuit || '').trim();
            let client = null;
            if (clientId) {
                client = await User.findOne({ _id: clientId, institution: instId });
            } else if (cleanNuit) {
                client = await User.findOne({
                    institution: instId,
                    role: 'client',
                    $or: [{ 'publicEmployee.nuit': cleanNuit }, { nuit: cleanNuit }]
                });
            }

            if (!client) {
                return res.status(404).json({
                    success: false,
                    message: `Nenhum cliente registado encontrado com o NUIT ${cleanNuit}. Cadastre o cliente primeiro em Clientes.`
                });
            }
            if (client.isBlocked) {
                return res.status(400).json({
                    success: false,
                    message: 'Este cliente encontra-se bloqueado e não pode solicitar crédito.'
                });
            }

            const resolvedSalary = Number(netSalary || client.publicEmployee?.netSalary || client.professionalInfo?.monthlyIncome || 0);
            const age = computeAge(client.dateOfBirth);
            const terms = calculatePayrollCreditTerms({
                requestedAmount: Number(requestedAmount),
                installments: Number(installments),
                netSalary: resolvedSalary,
                age,
                config: cfg
            });

            if (!terms.affordable) {
                return res.status(400).json({
                    success: false,
                    message: `A prestação mensal (${terms.monthlyPayment} MT) excede 1/3 do salário líquido (${terms.maxAllowedMonthlyPayment} MT).`
                });
            }

            // Actualizar dados de funcionário público no cliente
            const resolvedNuit = cleanNuit || client.publicEmployee?.nuit || client.nuit || '';
            client.publicEmployee = {
                ...(client.publicEmployee || {}),
                isPublicEmployee: true,
                nuit: resolvedNuit,
                organicCode: String(organicCode || client.publicEmployee?.organicCode || '').trim(),
                organicDescription: String(organicDescription || client.publicEmployee?.organicDescription || '').trim(),
                netSalary: resolvedSalary,
                lastVerifiedAt: new Date()
            };
            if (!client.nuit && resolvedNuit) {
                client.nuit = resolvedNuit;
            }
            await client.save();

            const canAutoApprove = ['owner', 'admin', 'manager', 'approver', 'super_admin'].includes(req.user.role);
            const now = new Date();
            const endDate = new Date(now.getFullYear(), now.getMonth() + terms.installments, now.getDate());

            const created = await Credit.create({
                client: client._id,
                institution: instId,
                agent: req.user._id,
                createdBy: req.user._id,
                amount: terms.requestedAmount,
                approvedAmount: terms.requestedAmount,
                interestRate: terms.annualInterestRate,
                term: terms.installments,
                periodicity: 'monthly',
                amortizationType: 'price',
                purpose: String(purposeType || 'Crédito Consumo').trim(),
                repaymentChannel: 'esistafe_payroll',
                discountFixationRequested: false,
                status: canAutoApprove ? 'approved' : 'pending',
                approvedAt: canAutoApprove ? now : undefined,
                approvedBy: canAutoApprove ? req.user._id : undefined,
                startDate: now,
                endDate,
                notes: `Retenção na Fonte (e-SISTAFE) | Seguro Vida: ${terms.lifeInsurance} MT | Custos Admin: ${terms.administrativeCosts} MT/mês | Taxa Mensal: ${terms.monthlyInterestRate}%`,
                makerChecker: {
                    requestedBy: req.user._id,
                    requestedAt: now,
                    ...(canAutoApprove ? { approvedBy: req.user._id, approvedAt: now, status: 'approved' } : { status: 'pending' })
                }
            });

            // Preservar valores exactos da simulação TQM (prestação mensal e total a pagar)
            await Credit.updateOne(
                { _id: created._id },
                {
                    $set: {
                        monthlyPayment: terms.monthlyPayment,
                        totalPayable: terms.updatedValue,
                        totalInterest: Math.max(0, terms.updatedValue - terms.requestedAmount),
                        remainingBalance: terms.updatedValue
                    }
                }
            );

            const finalCredit = await Credit.findById(created._id).populate('client', 'name nuit phone publicEmployee').lean();

            res.status(201).json({
                success: true,
                message: canAutoApprove
                    ? 'Solicitação de crédito registada e aprovada! Pronta para fixação de desconto.'
                    : 'Solicitação de crédito registada com sucesso! Aguarda aprovação para fixação de desconto.',
                data: {
                    credit: finalCredit,
                    simulation: terms
                }
            });
        } catch (error) {
            res.status(400).json({ success: false, message: error.message || 'Erro ao registar solicitação de crédito.' });
        }
    }
);

// @route   PUT /api/esistafe/credits/:id/approve
// @desc    Aprovar rapidamente crédito pendente de retenção na fonte
router.put(
    '/credits/:id/approve',
    authorize('owner', 'manager', 'admin', 'approver', 'super_admin'),
    auditAction('Credit', 'approve_esistafe_credit', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const credit = await Credit.findOne({ _id: req.params.id, institution: instId });
            if (!credit) {
                return res.status(404).json({ success: false, message: 'Crédito não encontrado.' });
            }
            if (!['pending', 'submitted', 'under_analysis', 'recommended'].includes(credit.status)) {
                return res.status(400).json({ success: false, message: 'Este crédito já não está pendente de aprovação.' });
            }

            credit.status = 'approved';
            credit.approvedAmount = credit.approvedAmount || credit.amount;
            credit.approvedAt = new Date();
            credit.approvedBy = req.user._id;
            credit.makerChecker = {
                ...(credit.makerChecker || {}),
                approvedBy: req.user._id,
                approvedAt: new Date(),
                status: 'approved'
            };
            await credit.save();

            res.json({ success: true, message: 'Crédito aprovado e pronto para fixação de desconto.', data: credit });
        } catch (error) {
            res.status(400).json({ success: false, message: error.message });
        }
    }
);

// @route   GET /api/esistafe/employees/:nuit/statement
// @desc    Situação financeira / extracto detalhado do funcionário público por NUIT
router.get('/employees/:nuit/statement', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const nuit = String(req.params.nuit || '').trim();
        if (!/^\d{9}$/.test(nuit)) {
            return res.status(400).json({ success: false, message: 'Introduza um NUIT válido com 9 dígitos.' });
        }

        const client = await User.findOne({
            institution: instId,
            role: 'client',
            $or: [{ 'publicEmployee.nuit': nuit }, { nuit }]
        }).lean();

        if (!client) {
            return res.status(404).json({
                success: false,
                message: `O NUIT ${nuit} não pertence a nenhum cliente registado nesta instituição.`
            });
        }

        const credits = await Credit.find({ institution: instId, client: client._id })
            .sort({ createdAt: -1 })
            .lean();

        const operations = await Promise.all(
            credits.map(async (cr) => {
                const [fixation, accomplishedList] = await Promise.all([
                    DiscountFixationRequest.findOne({ institution: instId, credit: cr._id })
                        .sort({ createdAt: -1 })
                        .lean(),
                    PayrollDeductionAccomplished.find({ institution: instId, credit: cr._id }).lean()
                ]);

                const payrollPaid = accomplishedList.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
                const totalPaid = Math.max(Number(cr.totalPaid) || 0, payrollPaid);
                const totalDue = Number(cr.totalPayable) || ((Number(cr.monthlyPayment) || 0) * (Number(cr.term) || 1)) || Number(cr.amount) || 0;
                const remaining = Math.max(0, Number((totalDue - totalPaid).toFixed(2)));

                let fixationLabel = 'Não solicitada';
                if (fixation) {
                    if (fixation.operatingType === 'D' || fixation.fixationStatus === 'CANCELADO') fixationLabel = 'Cancelada';
                    else if (fixation.fixationStatus === '100') fixationLabel = 'Fixada (Sucesso)';
                    else if (!fixation.fixationStatus || fixation.fixationStatus === 'PENDENTE') fixationLabel = 'Pendente';
                    else fixationLabel = `Rejeitada (${fixation.fixationStatus})`;
                }

                let conformidade = 'PENDENTE';
                if (['approved', 'awaiting_disbursement', 'disbursed', 'active', 'paid', 'overdue'].includes(cr.status)) {
                    conformidade = 'APROVADA';
                } else if (['rejected', 'cancelled'].includes(cr.status)) {
                    conformidade = 'RECUSADA';
                }

                const isGranted = ['disbursed', 'active', 'paid', 'overdue'].includes(cr.status) || Boolean(cr.disbursedAt);
                let estado = 'Em curso';
                if (['rejected', 'cancelled'].includes(cr.status)) estado = 'Recusado';
                else if (['pending', 'submitted', 'under_analysis', 'draft'].includes(cr.status)) estado = 'Aguardando aprovação';
                else if (cr.status === 'paid' || (isGranted && remaining <= 0.01)) estado = 'Quitado';
                else if (isGranted) estado = 'Concedido';
                else estado = 'Aprovado';

                return {
                    id: String(cr._id),
                    loanNumber: cr.loanNumber || '',
                    tipo: cr.purpose || 'Crédito Consumo',
                    nuit,
                    fullName: client.name,
                    dataCriacao: cr.createdAt,
                    valorSolicitado: Number(cr.approvedAmount || cr.amount || 0),
                    valorTotal: Number(totalDue.toFixed(2)),
                    prestacao: Number(cr.monthlyPayment || 0),
                    prestacoes: Number(cr.term || 0),
                    valorPago: Number(totalPaid.toFixed(2)),
                    porPagar: remaining,
                    conformidade,
                    fixacao: fixationLabel,
                    bankReference: fixation?.bankReference || null,
                    concedido: isGranted,
                    metodoConcessao: cr.disbursementMethod || null,
                    dataConcessao: cr.disbursedAt || null,
                    estado
                };
            })
        );

        res.json({
            success: true,
            data: {
                employee: serializeClientEmployee(client),
                operations
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/esistafe/fixations/pending-credits
// @desc    Listar créditos aprovados (e opcionalmente pendentes) aguardando fixação de desconto
router.get('/fixations/pending-credits', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const { search, includePending } = req.query;

        const allowedStatuses = includePending === 'true'
            ? ['pending', 'approved', 'disbursed', 'active']
            : ['approved', 'disbursed', 'active'];

        const credits = await Credit.find({
            institution: instId,
            status: { $in: allowedStatuses },
            discountFixationRequested: { $ne: true }
        })
            .populate('client', 'name nuit phone publicEmployee')
            .sort({ createdAt: -1 })
            .limit(150)
            .lean();

        const q = String(search || '').trim().toLowerCase();
        const mapped = credits
            .map((c) => {
                const empNuit = c.client?.publicEmployee?.nuit || c.client?.nuit || '';
                return {
                    id: String(c._id),
                    _id: c._id,
                    loanNumber: c.loanNumber || '',
                    status: c.status,
                    repaymentChannel: c.repaymentChannel || 'standard',
                    nuit: empNuit,
                    fullName: c.client?.name || 'Cliente',
                    organicCode: c.client?.publicEmployee?.organicCode || '',
                    organicDescription: c.client?.publicEmployee?.organicDescription || '',
                    amountRequested: Number(c.approvedAmount || c.amount || 0),
                    monthlyPayment: Number(c.monthlyPayment || Math.round((c.amount || 0) / Math.max(1, c.term || 1))),
                    installments: Number(c.term || 1),
                    createdAt: c.approvedAt || c.createdAt
                };
            })
            .filter((row) => {
                if (!q) return true;
                return (
                    row.nuit.toLowerCase().includes(q) ||
                    row.fullName.toLowerCase().includes(q) ||
                    row.loanNumber.toLowerCase().includes(q)
                );
            });

        res.json({ success: true, data: mapped });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   PUT /api/esistafe/fixations/:id/status
// @desc    Actualizar estado local de uma fixação (Confirmar '100' ou Rejeitar 'REJEITADO')
router.put(
    '/fixations/:id/status',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('DiscountFixationRequest', 'update_status', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const { fixationStatus, reason } = req.body || {};

            if (!fixationStatus || !['PENDENTE', '100', 'REJEITADO', 'CANCELADO'].includes(fixationStatus)) {
                return res.status(400).json({ success: false, message: 'Estado de fixação inválido.' });
            }

            const doc = await DiscountFixationRequest.findOne({ _id: req.params.id, institution: instId });
            if (!doc) {
                return res.status(404).json({ success: false, message: 'Pedido de fixação não encontrado.' });
            }

            doc.fixationStatus = fixationStatus === 'PENDENTE' ? null : fixationStatus;
            if (fixationStatus === 'CANCELADO') {
                doc.operatingType = 'D';
            }
            doc.reason = reason?.trim() || (fixationStatus === '100' ? 'Fixação confirmada com sucesso' : doc.reason);
            doc.lastSyncedAt = new Date();
            await doc.save();

            res.json({
                success: true,
                message: fixationStatus === '100'
                    ? `Fixação ${doc.bankReference} confirmada com sucesso (100). Crédito pronto para concessão.`
                    : `Estado da fixação actualizado para ${fixationStatus}.`,
                data: doc
            });
        } catch (error) {
            res.status(400).json({ success: false, message: error.message });
        }
    }
);

// Helper para listar créditos com fixação confirmada (100) elegíveis para concessão
const listGrantableCredits = async (instId, nuitFilter = '') => {
    const query = {
        institution: instId,
        fixationStatus: '100',
        operatingType: { $ne: 'D' },
        credit: { $ne: null }
    };
    if (nuitFilter) {
        query.employeeNuit = nuitFilter;
    }

    const successfulFixations = await DiscountFixationRequest.find(query)
        .populate({
            path: 'credit',
            populate: { path: 'client', select: 'name nuit phone publicEmployee' }
        })
        .sort({ createdAt: -1 })
        .lean();

    const seenCreditIds = new Set();
    const results = [];

    for (const fix of successfulFixations) {
        const cr = fix.credit;
        if (!cr || ['rejected', 'cancelled'].includes(cr.status)) continue;
        const crId = String(cr._id);
        if (seenCreditIds.has(crId)) continue;
        seenCreditIds.add(crId);

        const isGranted = ['disbursed', 'active', 'paid', 'overdue'].includes(cr.status) || Boolean(cr.disbursedAt);
        results.push({
            id: crId,
            loanNumber: cr.loanNumber || '',
            nuit: fix.employeeNuit || cr.client?.publicEmployee?.nuit || cr.client?.nuit || '',
            fullName: fix.employeeName || cr.client?.name || 'Cliente',
            amountRequested: Number(cr.approvedAmount || cr.amount || 0),
            monthlyPayment: Number(cr.monthlyPayment || fix.discountValue || 0),
            installments: Number(cr.term || 1),
            bankReference: fix.bankReference,
            startDate: fix.startDate,
            endDate: fix.endDate,
            isGranted,
            grantMethod: cr.disbursementMethod || null,
            grantDate: cr.disbursedAt || null,
            createdAt: cr.createdAt
        });
    }

    return results;
};

// @route   GET /api/esistafe/credits/grantable
// @desc    Listar todos os créditos com fixação confirmada (100) prontos para concessão
router.get('/credits/grantable', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const credits = await listGrantableCredits(instId);
        res.json({ success: true, data: { credits } });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/esistafe/credits/grantable/:nuit
// @desc    Pesquisar créditos com fixação confirmada (100) por NUIT
router.get('/credits/grantable/:nuit', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const nuit = String(req.params.nuit || '').trim();
        if (!/^\d{9}$/.test(nuit)) {
            return res.status(400).json({ success: false, message: 'Informe um NUIT válido com 9 dígitos.' });
        }

        const client = await User.findOne({
            institution: instId,
            role: 'client',
            $or: [{ 'publicEmployee.nuit': nuit }, { nuit }]
        }).lean();

        const credits = await listGrantableCredits(instId, nuit);
        if (!client && credits.length === 0) {
            return res.status(404).json({
                success: false,
                message: `Nenhum cliente ou crédito com fixação confirmada encontrado para o NUIT ${nuit}.`
            });
        }

        res.json({
            success: true,
            data: {
                employee: client
                    ? serializeClientEmployee(client)
                    : { fullName: credits[0]?.fullName || 'Funcionário Público', nuit },
                credits
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/esistafe/credits/:id/grant
// @desc    Conceder/desembolsar crédito com fixação de desconto confirmada (100)
router.post(
    '/credits/:id/grant',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('Credit', 'grant_esistafe_credit', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const rawMethod = String(req.body?.method || '').trim();
            if (!rawMethod) {
                return res.status(400).json({
                    success: false,
                    message: 'Seleccione o método de pagamento para a concessão do crédito.'
                });
            }

            const credit = await Credit.findOne({ _id: req.params.id, institution: instId }).populate('client', 'name');
            if (!credit) {
                return res.status(404).json({ success: false, message: 'Crédito não encontrado nesta instituição.' });
            }
            if (['disbursed', 'active', 'paid', 'overdue'].includes(credit.status) || credit.disbursedAt) {
                return res.status(400).json({ success: false, message: 'Este crédito já foi concedido anteriormente.' });
            }

            const hasConfirmedFixation = await DiscountFixationRequest.findOne({
                institution: instId,
                credit: credit._id,
                fixationStatus: '100',
                operatingType: { $ne: 'D' }
            }).lean();

            if (!hasConfirmedFixation) {
                return res.status(400).json({
                    success: false,
                    message: 'Este crédito ainda não possui uma fixação de desconto confirmada com sucesso (100).'
                });
            }

            const methodMap = {
                'Transferência Bancária': 'bank_transfer',
                'Cheque': 'cheque',
                'Numerário': 'cash',
                'M-Pesa': 'mpesa',
                'e-Mola': 'emola',
                bank_transfer: 'bank_transfer',
                cheque: 'cheque',
                cash: 'cash',
                mpesa: 'mpesa',
                emola: 'emola'
            };
            const mappedMethod = methodMap[rawMethod] || 'bank_transfer';
            const now = new Date();
            const amount = Number(credit.approvedAmount || credit.amount || 0);
            const monthly = Number(credit.monthlyPayment || hasConfirmedFixation.discountValue || 0);
            const term = Math.max(1, Number(credit.term || 1));

            // Gerar parcelas mensais se ainda não existirem
            const existingInstallments = await Installment.countDocuments({ credit: credit._id });
            const createdInstallmentIds = [];
            if (existingInstallments === 0 && monthly > 0) {
                const principalPerInstallment = Number((amount / term).toFixed(2));
                const interestPerInstallment = Math.max(0, Number((monthly - principalPerInstallment).toFixed(2)));
                for (let i = 1; i <= term; i++) {
                    const dueDate = new Date(now.getFullYear(), now.getMonth() + i, Math.min(28, now.getDate()));
                    const instDoc = await Installment.create({
                        credit: credit._id,
                        institution: instId,
                        installmentNumber: i,
                        dueDate,
                        amount: monthly,
                        principal: principalPerInstallment,
                        interest: interestPerInstallment,
                        totalAmount: monthly,
                        status: 'pending'
                    });
                    createdInstallmentIds.push(instDoc._id);
                }
            }

            const endDate = new Date(now.getFullYear(), now.getMonth() + term, Math.min(28, now.getDate()));
            const updateFields = {
                status: 'active',
                disbursedAt: now,
                startDate: now,
                firstDueDate: new Date(now.getFullYear(), now.getMonth() + 1, Math.min(28, now.getDate())),
                endDate,
                nextDueDate: new Date(now.getFullYear(), now.getMonth() + 1, Math.min(28, now.getDate())),
                disbursementMethod: mappedMethod,
                'makerChecker.disbursedBy': req.user._id,
                'makerChecker.disbursedAt': now,
                'makerChecker.status': 'disbursed'
            };
            if (createdInstallmentIds.length > 0) {
                updateFields.installments = createdInstallmentIds;
            }

            await Credit.updateOne(
                { _id: credit._id },
                {
                    $set: updateFields,
                    $push: {
                        workflowHistory: {
                            stage: 'disbursement',
                            action: 'grant_esistafe',
                            performedBy: req.user._id,
                            comment: `Crédito concedido via ${rawMethod} (Ref. Fixação: ${hasConfirmedFixation.bankReference})`,
                            timestamp: now
                        }
                    }
                }
            );

            // Registar saída de caixa sem bloquear a concessão se o caixa não estiver configurado
            try {
                const cashMethodMap = {
                    bank_transfer: 'transferencia',
                    cheque: 'cheque',
                    cash: 'dinheiro',
                    mpesa: 'mpesa',
                    emola: 'emola'
                };
                await cashflowService.registerTransaction({
                    institution: instId,
                    type: 'saida',
                    category: 'desembolso',
                    amount,
                    description: `Concessão Crédito Retenção na Fonte — ${credit.client?.name || ''} (${hasConfirmedFixation.bankReference})`,
                    reference: credit.loanNumber || hasConfirmedFixation.bankReference,
                    paymentMethod: cashMethodMap[mappedMethod] || 'transferencia',
                    date: now,
                    createdBy: req.user._id
                });
            } catch (cashErr) {
                console.warn('Aviso ao registar saída de caixa na concessão e-SISTAFE:', cashErr.message);
            }

            res.json({
                success: true,
                message: `Crédito concedido com sucesso via ${rawMethod}!`,
                data: {
                    id: String(credit._id),
                    grantMethod: rawMethod,
                    grantDate: now
                }
            });
        } catch (error) {
            res.status(400).json({ success: false, message: error.message || 'Erro ao conceder crédito.' });
        }
    }
);

// @route   GET /api/esistafe/reports/fixations
// @desc    Relatório de estado de fixações de desconto por período e estado
router.get('/reports/fixations', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const startDate = String(req.query.startDate || '').trim();
        const endDate = String(req.query.endDate || '').trim();
        const fixationStatus = String(req.query.fixationStatus || 'ALL').trim();

        const filter = { institution: instId };

        if (fixationStatus && fixationStatus !== 'ALL') {
            if (fixationStatus === 'SUCESSO' || fixationStatus === '100') {
                filter.fixationStatus = '100';
                filter.operatingType = { $ne: 'D' };
            } else if (fixationStatus === 'PENDENTE') {
                filter.fixationStatus = { $in: [null, '', 'PENDENTE'] };
                filter.operatingType = { $ne: 'D' };
            } else if (fixationStatus === 'INSUCESSO') {
                filter.$or = [
                    { operatingType: 'D' },
                    { fixationStatus: { $nin: [null, '', 'PENDENTE', '100'] } }
                ];
            }
        }

        if (startDate || endDate) {
            const dateFilter = {};
            if (startDate) {
                const s = new Date(startDate);
                if (!Number.isNaN(s.getTime())) {
                    s.setHours(0, 0, 0, 0);
                    dateFilter.$gte = s;
                }
            }
            if (endDate) {
                const e = new Date(endDate);
                if (!Number.isNaN(e.getTime())) {
                    e.setHours(23, 59, 59, 999);
                    dateFilter.$lte = e;
                }
            }
            if (Object.keys(dateFilter).length > 0) {
                filter.createdAt = dateFilter;
            }
        }

        const rows = await DiscountFixationRequest.find(filter)
            .sort({ createdAt: -1 })
            .limit(1000)
            .lean();

        const formatted = rows.map((r) => {
            let normalizedStatus = 'PENDENTE';
            if (r.operatingType === 'D' || r.fixationStatus === 'CANCELADO') normalizedStatus = 'CANCELADO';
            else if (r.fixationStatus === '100') normalizedStatus = '100';
            else if (r.fixationStatus && r.fixationStatus !== 'PENDENTE') normalizedStatus = r.fixationStatus;

            return {
                id: String(r._id),
                nuit: r.employeeNuit || '',
                fullName: r.employeeName || '',
                organicCode: r.organicCode || '',
                bankReference: r.bankReference,
                businessCode: r.businessCode || '',
                discountValue: Number(r.discountValue) || 0,
                startDate: r.startDate,
                endDate: r.endDate,
                operatingType: r.operatingType,
                deductionCode: resolveDeductionCode(r.deductionCode),
                fixationStatus: normalizedStatus,
                reason: r.reason || '',
                remarks: r.remarks || '',
                creationTime: r.createdAt
            };
        });

        res.json({
            success: true,
            data: formatted
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// =========================================================================
// ENDPOINTS ALINHADOS AO CONTRATO KUYAKANA (cedsif-kuyakana-api / web)
// Payloads exactos: ApiGatewayRequestPayload, ApiGatewayResponsePayload,
// FixationRequestPayloadModel (NUIT), FixationRequestPayloadByTokenModel (Token),
// RequestEntity (registo, actualização, cancelamento e listagem)
// =========================================================================

// @route   GET /api/esistafe/credit-requests/approved
// @desc    Listar créditos aprovados (espelho de Kuyakana GET /credit-requests/approved)
router.get('/credit-requests/approved', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const pageNum = Math.max(0, parseInt(req.query.page, 10) || 0);
        const sizeNum = Math.min(200, Math.max(1, parseInt(req.query.size, 10) || 25));
        const nuitQuery = String(req.query.nuit || '').trim();

        const credits = await Credit.find({
            institution: instId,
            status: { $in: ['approved', 'disbursed', 'active'] }
        })
            .populate('client', 'name nuit phone publicEmployee')
            .sort({ createdAt: -1 })
            .lean();

        const mapped = credits
            .map((c) => ({
                id: String(c._id),
                _id: c._id,
                loanNumber: c.loanNumber || '',
                nuit: c.client?.publicEmployee?.nuit || c.client?.nuit || '',
                fullName: c.client?.name || '',
                organicCode: c.client?.publicEmployee?.organicCode || '',
                requestedAmount: Number(c.approvedAmount || c.amount || 0),
                installments: Number(c.term || 1),
                monthlyPayment: Number(c.monthlyPayment || c.installmentAmount || 0),
                netSalary: Number(c.client?.publicEmployee?.netSalary || 0),
                approvalStatus: 'APROVADO',
                discountFixationRequested: Boolean(c.discountFixationRequested),
                creationTime: c.createdAt
            }))
            .filter((item) => !nuitQuery || item.nuit.includes(nuitQuery));

        const totalElements = mapped.length;
        const content = mapped.slice(pageNum * sizeNum, (pageNum + 1) * sizeNum);

        res.json({
            content,
            totalElements,
            totalPages: Math.max(1, Math.ceil(totalElements / sizeNum)),
            number: pageNum,
            size: sizeNum
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/esistafe/credit-requests/public-employee-data/:id
// @desc    Obter dados do funcionário público (fullName, nuit, organicCode) de um crédito
router.get('/credit-requests/public-employee-data/:id', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const credit = await Credit.findOne({ _id: req.params.id, institution: instId })
            .populate('client', 'name nuit publicEmployee')
            .lean();
        if (!credit || !credit.client) {
            return res.status(404).json({ success: false, message: 'Crédito ou funcionário não encontrado.' });
        }
        res.json({
            fullName: credit.client.name || '',
            nuit: credit.client.publicEmployee?.nuit || credit.client.nuit || '',
            organicCode: credit.client.publicEmployee?.organicCode || ''
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/esistafe/credit-requests/installments/:creditRequestId
// @desc    Obter número de prestações de um crédito (espelho Kuyakana)
router.get('/credit-requests/installments/:creditRequestId', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const credit = await Credit.findOne({ _id: req.params.creditRequestId, institution: instId })
            .select('term')
            .lean();
        if (!credit) {
            return res.status(404).json({ success: false, message: 'Solicitação de crédito não encontrada.' });
        }
        res.json(Number(credit.term || 1));
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/esistafe/credit-requests/netSalary/:creditRequestId
// @desc    Obter salário líquido associado a um crédito (espelho Kuyakana)
router.get('/credit-requests/netSalary/:creditRequestId', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const credit = await Credit.findOne({ _id: req.params.creditRequestId, institution: instId })
            .populate('client', 'publicEmployee professionalInfo')
            .lean();
        if (!credit) {
            return res.status(404).json({ success: false, message: 'Solicitação de crédito não encontrada.' });
        }
        const salary = Number(
            credit.client?.publicEmployee?.netSalary ||
            credit.client?.professionalInfo?.monthlyIncome ||
            0
        );
        res.json(salary);
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/esistafe/credit-requests/credit-bank-reference/:bankReference
// @desc    Validar/incrementar referência bancária única (espelho de Kuyakana CreditRequestResource.getCreditBankReference)
router.get('/credit-requests/credit-bank-reference/:bankReference', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const candidate = String(req.params.bankReference || '').trim();
        if (candidate.length < 3) {
            return res.status(400).json({ success: false, message: 'Referência Bancária Inválida.' });
        }
        const existing = await DiscountFixationRequest.find({
            institution: instId,
            bankReference: new RegExp(`^${candidate.slice(0, -3).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
        }).select('bankReference').lean();

        const nextRef = resolveNextBankReference(candidate, existing.map((e) => e.bankReference));
        res.json({ bankReference: nextRef });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message || 'Referência Bancária Inválida.' });
    }
});

// @route   GET /api/esistafe/credit-requests/credit-discount-fixation-requests
// @desc    Listar pedidos activos de fixação de desconto de crédito em formato paginado Kuyakana (RequestEntity)
router.get('/credit-requests/credit-discount-fixation-requests', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const pageNum = Math.max(0, parseInt(req.query.page, 10) || 0);
        const sizeNum = Math.min(200, Math.max(1, parseInt(req.query.size, 10) || 25));

        const filter = {
            institution: instId,
            recordStatus: { $ne: 'INACTIVE' }
        };

        const [rows, totalElements] = await Promise.all([
            DiscountFixationRequest.find(filter)
                .sort({ updatedAt: -1, createdAt: -1 })
                .skip(pageNum * sizeNum)
                .limit(sizeNum)
                .lean(),
            DiscountFixationRequest.countDocuments(filter)
        ]);

        res.json({
            content: rows.map(serializeKuyakanaRequestEntity),
            totalElements,
            totalPages: Math.max(1, Math.ceil(totalElements / sizeNum)),
            number: pageNum,
            size: sizeNum
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/esistafe/credit-requests/credit-discount-fixation-request
// @desc    Enviar ApiGatewayRequestPayload de criação (C) ao API Gateway e-SISTAFE (espelho exacto Kuyakana)
router.post(
    '/credit-requests/credit-discount-fixation-request',
    authorize('owner', 'manager', 'admin', 'financial', 'analyst', 'super_admin'),
    auditAction('DiscountFixationRequest', 'gateway_create_request', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            if (!institution) {
                return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
            }
            const cfg = institution.settings?.esistafeConfig || {};
            const gatewayPayload = buildApiGatewayRequestPayload(req.body || {}, cfg);
            const gatewayResult = await submitFixationRequest(cfg, gatewayPayload);

            res.json(gatewayResult.raw);
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao solicitar fixação de desconto de crédito na API Gateway.'
            });
        }
    }
);

// @route   POST /api/esistafe/credit-requests/update-credit-discount-fixation-request
// @desc    Enviar ApiGatewayRequestPayload de actualização (U) ou cancelamento (D) ao API Gateway (espelho exacto Kuyakana)
router.post(
    '/credit-requests/update-credit-discount-fixation-request',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('DiscountFixationRequest', 'gateway_update_request', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            if (!institution) {
                return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
            }
            const cfg = institution.settings?.esistafeConfig || {};
            const gatewayPayload = buildApiGatewayRequestPayload(req.body || {}, cfg);
            const gatewayResult = await submitFixationRequest(cfg, gatewayPayload);

            res.json(gatewayResult.raw);
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao actualizar/cancelar fixação de desconto de crédito na API Gateway.'
            });
        }
    }
);

// @route   POST /api/esistafe/credit-requests/token-discount-fixation-request
// @desc    Enviar DiscountFixationRequestByTokenModel ao API Gateway e-SISTAFE (sem employeeNuit/organicCode, espelho Kuyakana)
router.post(
    '/credit-requests/token-discount-fixation-request',
    authorize('owner', 'manager', 'admin', 'financial', 'analyst', 'super_admin'),
    auditAction('DiscountFixationRequest', 'gateway_token_request', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            if (!institution) {
                return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
            }
            const cfg = institution.settings?.esistafeConfig || {};
            const rawItems = Array.isArray(req.body?.payload) ? req.body.payload : [req.body];
            const tokenItems = rawItems.map((item) => buildTokenFixationItemPayload(item, cfg));

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: req.body?.transactionCode || cfg.transactionCode || '001',
                payload: tokenItems
            });

            res.json(gatewayResult.raw);
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao enviar pedido de fixação por token à API Gateway.'
            });
        }
    }
);

// @route   POST /api/esistafe/credit-requests/new-credit-discount-fixation-request
// @desc    Persistir RequestEntity após resposta da API Gateway (espelho de Kuyakana CreditRequestResource.requestCreditDiscountFixation)
router.post(
    '/credit-requests/new-credit-discount-fixation-request',
    authorize('owner', 'manager', 'admin', 'financial', 'analyst', 'super_admin'),
    auditAction('DiscountFixationRequest', 'register_kuyakana_fixation', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).lean();
            const cfg = institution?.settings?.esistafeConfig || {};
            const body = req.body || {};

            const creditRequestId = body.creditRequestId || body.creditId || null;
            let creditDoc = null;
            let clientDoc = null;

            if (creditRequestId) {
                creditDoc = await Credit.findOne({ _id: creditRequestId, institution: instId }).populate('client');
                if (!creditDoc) {
                    return res.status(404).json({
                        success: false,
                        message: 'Erro ao marcar a solicitação de crédito com o estado de fixação de desconto solicitada.'
                    });
                }
                clientDoc = creditDoc.client || null;
            }

            if (!body.bankReference || !body.startDate || !body.endDate || !body.discountValue) {
                return res.status(400).json({
                    success: false,
                    message: 'Campos obrigatórios: bankReference, startDate, endDate e discountValue.'
                });
            }

            const remarks = String(body.remarks || 'Criação do pedido de fixação').trim();
            const parentId = body.parentId || body.parentRequest || null;

            if (remarks.includes('Reprocesso') && parentId) {
                const parentDoc = await DiscountFixationRequest.findOne({ _id: parentId, institution: instId });
                if (!parentDoc) {
                    return res.status(404).json({
                        success: false,
                        message: 'Erro ao marcar a solicitação de fixação de desconto de crédito com o estado de reprocessado.'
                    });
                }
                parentDoc.reprocessed = true;
                await parentDoc.save();
            }

            const createdDoc = await DiscountFixationRequest.create({
                institution: instId,
                credit: creditDoc?._id || null,
                client: clientDoc?._id || null,
                createdBy: req.user._id,
                parentRequest: parentId || null,
                employeeNuit: String(body.employeeNuit || clientDoc?.publicEmployee?.nuit || clientDoc?.nuit || '').trim(),
                employeeName: String(body.employeeName || clientDoc?.name || '').trim(),
                employeeToken: String(body.token || body.employeeToken || '').trim(),
                organicCode: String(body.organicCode || clientDoc?.publicEmployee?.organicCode || '').trim(),
                organicDescription: String(body.organicDescription || clientDoc?.publicEmployee?.organicDescription || '').trim(),
                transactionCode: String(body.transactionCode || cfg.transactionCode || '001').trim(),
                businessCode: String(body.businessCode || '').trim(),
                bankReference: String(body.bankReference).trim(),
                deductionCode: resolveDeductionCode(body.deductionCode, cfg),
                discountValue: Number(body.discountValue),
                startDate: formatMonthYear(body.startDate),
                endDate: formatMonthYear(body.endDate),
                operatingType: String(body.operatingType || 'C').trim().toUpperCase(),
                statusCode: String(body.statusCode || '200').trim(),
                fixationStatus: body.fixationStatus ?? null,
                reason: body.reason ?? null,
                remarks,
                requestType: body.token || body.employeeToken ? 'TOKEN' : 'CREDIT',
                recordStatus: 'ACTIVE',
                gatewayMode: cfg.mode === 'production' ? 'production' : 'sandbox'
            });

            if (creditDoc) {
                creditDoc.repaymentChannel = 'esistafe_payroll';
                creditDoc.discountFixationRequested = true;
                await creditDoc.save();
            }

            res.json(serializeKuyakanaRequestEntity(createdDoc));
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao registar pedido de fixação de desconto de crédito.'
            });
        }
    }
);

// @route   POST /api/esistafe/credit-requests/update-credit-discount-fixation
// @desc    Persistir actualização (U) de fixação com histórico por bankReference (espelho exacto Kuyakana)
router.post(
    '/credit-requests/update-credit-discount-fixation',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('DiscountFixationRequest', 'update_kuyakana_fixation', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const body = req.body || {};
            const bankReference = String(body.bankReference || '').trim();
            if (!bankReference) {
                return res.status(400).json({ success: false, message: 'Referência bancária (bankReference) é obrigatória.' });
            }

            const existing = await DiscountFixationRequest.findOne({
                institution: instId,
                bankReference,
                recordStatus: { $ne: 'INACTIVE' }
            }).sort({ createdAt: -1 });

            if (!existing) {
                return res.status(404).json({
                    success: false,
                    message: 'Nenhuma Fixação de desconto de crédito encontrada.'
                });
            }

            existing.recordStatus = 'INACTIVE';
            await existing.save();

            const newRow = await DiscountFixationRequest.create({
                institution: instId,
                credit: existing.credit,
                client: existing.client,
                createdBy: req.user._id,
                parentRequest: existing._id,
                employeeNuit: existing.employeeNuit,
                employeeName: existing.employeeName,
                employeeToken: existing.employeeToken,
                organicCode: existing.organicCode,
                organicDescription: existing.organicDescription,
                transactionCode: String(body.transactionCode || existing.transactionCode || '001').trim(),
                businessCode: String(body.businessCode || existing.businessCode || '').trim(),
                bankReference: existing.bankReference,
                deductionCode: resolveDeductionCode(body.deductionCode || existing.deductionCode),
                discountValue: Number(body.discountValue || existing.discountValue),
                startDate: formatMonthYear(body.startDate || existing.startDate),
                endDate: formatMonthYear(body.endDate || existing.endDate),
                operatingType: String(body.operatingType || 'U').trim().toUpperCase(),
                statusCode: String(body.statusCode || existing.statusCode || '200').trim(),
                fixationStatus: null,
                remarks: String(body.remarks || 'Actualização do pedido de fixação').trim(),
                requestType: existing.requestType || 'CREDIT',
                recordStatus: 'ACTIVE',
                gatewayMode: existing.gatewayMode || 'sandbox'
            });

            res.json(serializeKuyakanaRequestEntity(newRow));
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao actualizar fixação de desconto de crédito.'
            });
        }
    }
);

// @route   POST /api/esistafe/credit-requests/cancel-credit-discount-fixation
// @desc    Persistir cancelamento (D) de fixação com histórico por bankReference (espelho exacto Kuyakana)
router.post(
    '/credit-requests/cancel-credit-discount-fixation',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('DiscountFixationRequest', 'cancel_kuyakana_fixation', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const body = req.body || {};
            const bankReference = String(body.bankReference || '').trim();
            if (!bankReference) {
                return res.status(400).json({ success: false, message: 'Referência bancária (bankReference) é obrigatória.' });
            }

            const existing = await DiscountFixationRequest.findOne({
                institution: instId,
                bankReference,
                recordStatus: { $ne: 'INACTIVE' }
            }).sort({ createdAt: -1 });

            if (!existing) {
                return res.status(404).json({
                    success: false,
                    message: 'Nenhuma Fixação de desconto de crédito encontrada.'
                });
            }

            existing.recordStatus = 'INACTIVE';
            await existing.save();

            const canceledRow = await DiscountFixationRequest.create({
                institution: instId,
                credit: existing.credit,
                client: existing.client,
                createdBy: req.user._id,
                parentRequest: existing._id,
                employeeNuit: existing.employeeNuit,
                employeeName: existing.employeeName,
                employeeToken: existing.employeeToken,
                organicCode: existing.organicCode,
                organicDescription: existing.organicDescription,
                transactionCode: String(body.transactionCode || existing.transactionCode || '001').trim(),
                businessCode: String(body.businessCode || existing.businessCode || '').trim(),
                bankReference: existing.bankReference,
                deductionCode: resolveDeductionCode(body.deductionCode || existing.deductionCode),
                discountValue: Number(body.discountValue || existing.discountValue),
                startDate: formatMonthYear(body.startDate || existing.startDate),
                endDate: formatMonthYear(body.endDate || existing.endDate),
                operatingType: String(body.operatingType || 'D').trim().toUpperCase(),
                statusCode: String(body.statusCode || existing.statusCode || '200').trim(),
                fixationStatus: null,
                remarks: String(body.remarks || 'Cancelamento de retenção na fonte').trim(),
                requestType: existing.requestType || 'CREDIT',
                recordStatus: 'ACTIVE',
                gatewayMode: existing.gatewayMode || 'sandbox'
            });

            res.json(serializeKuyakanaRequestEntity(canceledRow));
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao cancelar fixação de desconto de crédito.'
            });
        }
    }
);

// @route   GET /api/esistafe/credit-requests/success-fixation-credit/:nuit
// @desc    Listar créditos com fixação confirmada (100) por NUIT (espelho exacto Kuyakana)
router.get('/credit-requests/success-fixation-credit/:nuit', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const nuit = String(req.params.nuit || '').trim();
        if (!/^\d{9}$/.test(nuit)) {
            return res.status(400).json({ success: false, message: 'Informe um NUIT válido com 9 dígitos.' });
        }
        const credits = await listGrantableCredits(instId, nuit);
        if (credits.length === 0) {
            return res.status(204).send();
        }
        res.json(credits);
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   PATCH /api/esistafe/credit-requests/grant/:id/:method
// @desc    Conceder crédito com fixação confirmada (100) — espelho de Kuyakana PATCH /credit-requests/grant/{id}/{method}
router.patch(
    '/credit-requests/grant/:id/:method',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('Credit', 'grant_esistafe_credit_kuyakana', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const rawMethod = decodeURIComponent(String(req.params.method || '').trim());
            if (!rawMethod) {
                return res.status(400).json({ success: false, message: 'Método de concessão obrigatório.' });
            }

            const credit = await Credit.findOne({ _id: req.params.id, institution: instId }).populate('client', 'name');
            if (!credit) {
                return res.status(404).json({ success: false, message: 'Solicitação de Crédito não encontrada.' });
            }
            if (['disbursed', 'active', 'paid', 'overdue'].includes(credit.status) || credit.disbursedAt) {
                return res.status(400).json({ success: false, message: 'Crédito já concedido para esta solicitação.' });
            }

            const hasConfirmedFixation = await DiscountFixationRequest.findOne({
                institution: instId,
                credit: credit._id,
                fixationStatus: '100',
                operatingType: { $ne: 'D' }
            }).lean();

            if (!hasConfirmedFixation) {
                return res.status(400).json({
                    success: false,
                    message: 'Este crédito ainda não possui fixação de desconto confirmada com sucesso (100).'
                });
            }

            const methodMap = {
                'Transferência Bancária': 'bank_transfer',
                'Cheque': 'cheque',
                'Numerário': 'cash',
                'M-Pesa': 'mpesa',
                'e-Mola': 'emola',
                bank_transfer: 'bank_transfer',
                cheque: 'cheque',
                cash: 'cash',
                mpesa: 'mpesa',
                emola: 'emola'
            };
            const mappedMethod = methodMap[rawMethod] || 'bank_transfer';
            const now = new Date();
            const amount = Number(credit.approvedAmount || credit.amount || 0);
            const monthly = Number(credit.monthlyPayment || hasConfirmedFixation.discountValue || 0);
            const term = Math.max(1, Number(credit.term || 1));

            const existingInstallments = await Installment.countDocuments({ credit: credit._id });
            const createdInstallmentIds = [];
            if (existingInstallments === 0 && monthly > 0) {
                const principalPerInstallment = Number((amount / term).toFixed(2));
                const interestPerInstallment = Math.max(0, Number((monthly - principalPerInstallment).toFixed(2)));
                for (let i = 1; i <= term; i++) {
                    const dueDate = new Date(now.getFullYear(), now.getMonth() + i, Math.min(28, now.getDate()));
                    const instDoc = await Installment.create({
                        credit: credit._id,
                        institution: instId,
                        installmentNumber: i,
                        dueDate,
                        amount: monthly,
                        principal: principalPerInstallment,
                        interest: interestPerInstallment,
                        totalAmount: monthly,
                        status: 'pending'
                    });
                    createdInstallmentIds.push(instDoc._id);
                }
            }

            const endDate = new Date(now.getFullYear(), now.getMonth() + term, Math.min(28, now.getDate()));
            await Credit.updateOne(
                { _id: credit._id },
                {
                    $set: {
                        status: 'active',
                        disbursedAt: now,
                        startDate: now,
                        firstDueDate: new Date(now.getFullYear(), now.getMonth() + 1, Math.min(28, now.getDate())),
                        endDate,
                        nextDueDate: new Date(now.getFullYear(), now.getMonth() + 1, Math.min(28, now.getDate())),
                        disbursementMethod: mappedMethod,
                        ...(createdInstallmentIds.length > 0 ? { installments: createdInstallmentIds } : {})
                    }
                }
            );

            res.json({
                id: String(credit._id),
                granted: true,
                grantMethod: rawMethod,
                grantDate: now
            });
        } catch (error) {
            res.status(400).json({ success: false, message: error.message || 'Erro ao conceder crédito.' });
        }
    }
);

// @route   POST /api/esistafe/gateway/response
// @desc    Consultar resposta no API Gateway e-SISTAFE enviando ApiGatewayResponsePayload exacto ({ transactionCode, businessCodes })
router.post('/gateway/response', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }

        const cfg = institution.settings?.esistafeConfig || {};
        const responsePayload = buildApiGatewayResponsePayload(req.body || {}, cfg);
        if (responsePayload.businessCodes.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Informe pelo menos um businessCode em businessCodes.'
            });
        }

        const relatedDocs = await DiscountFixationRequest.find({
            institution: instId,
            businessCode: { $in: responsePayload.businessCodes }
        }).lean();

        const gatewayResp = await queryFixationResponses(cfg, {
            transactionCode: responsePayload.transactionCode,
            businessCodes: responsePayload.businessCodes,
            requestDocs: relatedDocs
        });

        res.json(gatewayResp.raw);
    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message || 'Erro ao consultar resposta no API Gateway e-SISTAFE.'
        });
    }
});

// @route   POST /api/esistafe/gateway/api-gateway-response
// @desc    Executar manualmente a task agendada apiGatewayResponse (espelho de Kuyakana PublicEmployeeServiceImpl.apiGatewayResponse)
router.post(
    '/gateway/api-gateway-response',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const summary = await apiGatewayResponse({
                institutionId: instId,
                fromCron: false
            });
            res.json({
                success: true,
                message: `Task apiGatewayResponse executada: ${summary.updatedCount} pedido(s) actualizado(s) de ${summary.processed} verificado(s).`,
                data: summary
            });
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao executar task apiGatewayResponse.'
            });
        }
    }
);

// @route   GET /api/esistafe/reports/discounts/:startDate/:endDate/:fixationStatus/:reportType
// @desc    Relatório de descontos por período, estado e tipo (espelho de Kuyakana ReportResource)
router.get('/reports/discounts/:startDate/:endDate/:fixationStatus/:reportType', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const { startDate, endDate, fixationStatus, reportType } = req.params;
        const filter = { institution: instId };

        const upperStatus = String(fixationStatus || '').trim().toUpperCase();
        if (upperStatus === 'SUCESSO' || upperStatus === '100') {
            filter.fixationStatus = '100';
            filter.operatingType = { $ne: 'D' };
        } else if (upperStatus === 'PENDENTE') {
            filter.fixationStatus = { $in: [null, '', 'PENDENTE'] };
            filter.operatingType = { $ne: 'D' };
        } else if (upperStatus === 'ERRO' || upperStatus === 'INSUCESSO') {
            filter.$or = [
                { operatingType: 'D' },
                { fixationStatus: { $nin: [null, '', 'PENDENTE', '100'] } }
            ];
        }

        const upperType = String(reportType || '').trim().toUpperCase();
        if (upperType === 'CREDITO' || upperType === 'CREDIT') {
            filter.requestType = { $in: ['CREDIT', null] };
        } else if (upperType === 'TOKEN') {
            filter.requestType = 'TOKEN';
        } else if (upperType === 'CAPITAL') {
            filter.requestType = 'CAPITAL';
        }

        const dateFilter = {};
        if (startDate) {
            const s = new Date(startDate);
            if (!Number.isNaN(s.getTime())) {
                s.setHours(0, 0, 0, 0);
                dateFilter.$gte = s;
            }
        }
        if (endDate) {
            const e = new Date(endDate);
            if (!Number.isNaN(e.getTime())) {
                e.setHours(23, 59, 59, 999);
                dateFilter.$lte = e;
            }
        }
        if (Object.keys(dateFilter).length > 0) {
            filter.createdAt = dateFilter;
        }

        const rows = await DiscountFixationRequest.find(filter)
            .sort({ createdAt: 1 })
            .limit(1000)
            .lean();

        res.json(rows.map((r) => ({
            nuit: r.employeeNuit || '',
            bankReference: r.bankReference,
            discountValue: Number(r.discountValue) || 0,
            creationTime: r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 10) : null,
            startDate: r.startDate,
            endDate: r.endDate,
            remarks: r.remarks || '',
            fixationStatus: r.fixationStatus ?? null,
            reason: r.reason ?? null
        })));
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

export default router;
