import express from 'express';
import Promotion from '../models/Promotion.js';
import CreditPackage from '../models/CreditPackage.js';
import promotionService from '../services/promotionService.js';
import Credit from '../models/Credit.js';
import Installment from '../models/Installment.js';
import User from '../models/User.js';
import Commission from '../models/Commission.js';
import Contract from '../models/Contract.js';
import Payment from '../models/Payment.js';
import contractService from '../services/contractService.js';
import smsService from '../services/sms.js';
import { mpesaService } from '../services/mpesaService.js';
import { evaluateClientIdentityEligibility } from '../utils/identityEligibility.js';
import { protect, authorize } from '../middleware/auth.js';
import {
    requirePermission,
    enforceSegregationOfDuties,
    requireApprovalLimit,
    requireFeature,
    checkUserPermission,
    evaluateSegregationForUser,
    evaluateDisbursementSegregation
} from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';
import { emitInstitutionRealtimeEvent } from '../services/realtimeEvents.js';
import { notifyInstitutionActivity } from '../services/institutionActivityNotifier.js';
import { creditRequestValidation, validate } from '../middleware/validation.js';
import { addMonths } from 'date-fns';
import { calculateConfidence } from '../services/confidenceService.js';
import simulationService from '../services/simulationService.js';
import cashflowService from '../services/cashflowService.js';
import fs from 'fs';
import path from 'path';
import CashTransaction from '../models/CashTransaction.js';
import uploadCollateral from '../middleware/uploadCollateralMiddleware.js';
import uploadCorrectionEvidence from '../middleware/uploadCorrectionEvidenceMiddleware.js';
import uploadDisbursementProof from '../middleware/uploadDisbursementProofMiddleware.js';
import uploadSignedContract from '../middleware/uploadSignedContractMiddleware.js';
import emailService from '../services/emailService.js';
import notificationService from '../services/notificationService.js';
import Document from '../models/Document.js';
import Institution from '../models/Institution.js';
import Notification from '../models/Notification.js';
import { getClientEffectiveLimit, evaluateClientLimit } from '../services/creditLimitService.js';
import { addDays } from 'date-fns';

const router = express.Router();
router.use(protect, requireFeature('loans'));

const createSafeNotification = async (payload) => {
    try {
        if (!payload?.user) return null;
        return await Notification.create(payload);
    } catch (err) {
        console.error('[Notification] Erro ao criar notificação de crédito:', err.message);
        return null;
    }
};

// @route   GET /api/credits/simulator-options
// @desc    Obter limites personalizados e opções de prazos do simulador
// @access  Private (Client, Agent, Manager, Owner)
router.get('/simulator-options', protect, async (req, res) => {
    try {
        let instId = req.institutionId || req.user.institution?._id || req.user.institution;
        if (instId && typeof instId === 'object' && instId._id) {
            instId = instId._id;
        }

        let institution = null;
        if (instId) {
            try {
                institution = await Institution.findById(instId);
            } catch (err) {
                console.warn('Erro ao buscar instituição por id:', err.message);
            }
        }
        if (!institution) {
            institution = await Institution.findOne({ isActive: true }) || await Institution.findOne();
        }

        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada' });
        }

        const simConfig = institution.settings?.creditSimulator || {
            minAmount: 500,
            initialAmount: 2000,
            maxAmount: 50000,
            stepAmount: 100,
            newClientLimit: 2000,
            recurringClientMaxLimit: 20000,
            terms: [
                { days: 15, label: '15 Dias', active: true, interestRate: 10, feeRate: 0, fixedFee: 0, description: 'Microcrédito de curto prazo (15 dias)' },
                { days: 21, label: '21 Dias', active: true, interestRate: 15, feeRate: 0, fixedFee: 0, description: 'Microcrédito de médio prazo (21 dias)' },
                { days: 30, label: '30 Dias', active: true, interestRate: 20, feeRate: 0, fixedFee: 0, description: 'Microcrédito regular (30 dias)' }
            ],
            calculationMethod: 'flat',
            taxRate: 0
        };

        // Obter apenas os prazos activos configurados pela instituição
        const allTerms = simConfig.terms || [];
        const activeTerms = allTerms.filter(t => t.active);
        const effectiveTerms = activeTerms.length > 0 ? activeTerms : [
            { days: 15, label: '15 Dias', active: true, interestRate: 10, feeRate: 0, fixedFee: 0 },
            { days: 21, label: '21 Dias', active: true, interestRate: 15, feeRate: 0, fixedFee: 0 },
            { days: 30, label: '30 Dias', active: true, interestRate: 20, feeRate: 0, fixedFee: 0 }
        ];

        // Limite pessoal autorizado do cliente
        const clientLimit = await getClientEffectiveLimit(req.user, institution);
        const tier = req.user.creditLimit?.tier || 'level_1';
        const tierLabel = req.user.creditLimit?.tierLabel || 'Nível 1 — Novo Cliente';

        res.json({
            success: true,
            data: {
                clientLimit,
                tier,
                tierLabel,
                minAmount: simConfig.minAmount || 500,
                initialAmount: Math.min(simConfig.initialAmount || 2000, clientLimit),
                maxAmount: simConfig.maxAmount || 50000,
                stepAmount: simConfig.stepAmount || 100,
                terms: effectiveTerms,
                calculationMethod: simConfig.calculationMethod || 'flat',
                taxRate: simConfig.taxRate || 0,
                dailyLateFee: simConfig.dailyLateFee || 100,
                institutionName: institution.name,
                currency: institution.settings?.currency || 'MT'
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/credits/simulate
// @desc    Simular crédito
// @access  Private (Client)
router.post('/simulate', protect, async (req, res) => {
    try {
        const { amount, term, interestRate, periodicity, startDate, amortizationType } = req.body;

        if (!amount || !term) {
            return res.status(400).json({
                success: false,
                message: 'Valor e prazo são obrigatórios'
            });
        }

        const numAmount = parseFloat(amount);
        const numTerm = parseInt(term);
        let instId = req.institutionId || req.user.institution?._id || req.user.institution;
        if (instId && typeof instId === 'object' && instId._id) {
            instId = instId._id;
        }

        let institution = null;
        if (instId) {
            try {
                institution = await Institution.findById(instId);
            } catch (err) {}
        }
        if (!institution) {
            institution = await Institution.findOne({ isActive: true }) || await Institution.findOne();
        }

        // Se for cliente, validar se todos os documentos obrigatórios foram submetidos para análise
        if (req.user && req.user.role === 'client') {
            const REQUIRED_DOC_TYPES = ['identity_card', 'identity_back', 'nuit', 'residence_proof', 'income_proof', 'selfie'];
            const userDocs = await Document.find({
                client: req.user._id,
                type: { $in: REQUIRED_DOC_TYPES },
                $or: [
                    { isVerified: true },
                    { rejectionReason: { $exists: false } },
                    { rejectionReason: null },
                    { rejectionReason: '' }
                ]
            });

            const submittedTypes = new Set(userDocs.map(d => d.type));
            const missing = REQUIRED_DOC_TYPES.filter(t => !submittedTypes.has(t));
            if (missing.length > 0) {
                return res.status(403).json({
                    success: false,
                    message: 'Para simular crédito, é necessário submeter todos os documentos obrigatórios para análise.',
                    missingDocuments: missing
                });
            }

            // Validar se o valor solicitado respeita o limite progressivo do cliente
            const clientLimit = await getClientEffectiveLimit(req.user, institution);
            if (numAmount > clientLimit) {
                return res.status(400).json({
                    success: false,
                    message: `O valor simulado (${numAmount.toLocaleString('pt-MZ')} MT) excede o seu limite autorizado atual (${clientLimit.toLocaleString('pt-MZ')} MT).`,
                    clientLimit
                });
            }
        }

        const simConfig = institution?.settings?.creditSimulator;

        // Se for um dos prazos do microcrédito (15, 21 ou 30 dias)
        if ([15, 21, 30].includes(numTerm)) {
            const configuredTerms = simConfig?.terms || [
                { days: 15, label: '15 Dias', active: true, interestRate: 10, feeRate: 0, fixedFee: 0 },
                { days: 21, label: '21 Dias', active: true, interestRate: 15, feeRate: 0, fixedFee: 0 },
                { days: 30, label: '30 Dias', active: true, interestRate: 20, feeRate: 0, fixedFee: 0 }
            ];

            const termConfig = configuredTerms.find(t => Number(t.days) === numTerm);
            if (termConfig && !termConfig.active && req.user.role === 'client') {
                return res.status(400).json({
                    success: false,
                    message: `O prazo de ${numTerm} dias não se encontra ativo no momento para esta instituição.`
                });
            }

            const effectiveRate = interestRate !== undefined 
                ? parseFloat(interestRate) 
                : (termConfig?.interestRate !== undefined ? termConfig.interestRate : 10);
            const feeRate = termConfig?.feeRate || 0;
            const fixedFee = termConfig?.fixedFee || 0;
            const taxRate = simConfig?.taxRate || 0;

            const totalInterest = Math.round((numAmount * (effectiveRate / 100)) * 100) / 100;
            const fees = Math.round(((numAmount * (feeRate / 100)) + fixedFee) * 100) / 100;
            const taxes = Math.round(((totalInterest + fees) * (taxRate / 100)) * 100) / 100;
            const totalPayable = Math.round((numAmount + totalInterest + fees + taxes) * 100) / 100;

            const start = startDate ? new Date(startDate) : new Date();
            const dueDate = addDays(start, numTerm);

            const summary = {
                amount: numAmount,
                term: numTerm,
                termDays: numTerm,
                periodicity: 'daily',
                interestRate: effectiveRate,
                totalInterest,
                fees,
                taxes,
                totalPayable,
                monthlyPayment: totalPayable, // No microcrédito de curto prazo (15, 21, 30 dias), é prestação única/reembolso no vencimento
                startDate: start,
                dueDate,
                dailyLateFee: simConfig?.dailyLateFee || 100,
                amortizationType: simConfig?.calculationMethod || 'flat'
            };

            return res.json({
                success: true,
                data: summary,
                schedule: [{
                    installmentNumber: 1,
                    dueDate,
                    principalPart: numAmount,
                    interestPart: totalInterest,
                    feePart: fees,
                    taxPart: taxes,
                    totalPayment: totalPayable,
                    remainingBalance: 0
                }]
            });
        }

        let rate = interestRate || req.institution?.settings?.interestRates?.default || 10;
        let appliedPromotion = null;
        let appliedPackage = null;

        // Pacote de crédito comercial
        if (req.body.packageId) {
            const pkg = await CreditPackage.findById(req.body.packageId);
            if (pkg && pkg.status === 'active') {
                appliedPackage = {
                    _id: pkg._id,
                    name: pkg.name,
                    badge: pkg.badge,
                    interestRate: pkg.interestRate,
                    benefits: pkg.benefits
                };
                rate = pkg.interestRate;
            }
        }

        // Promoção ou cupom promocional
        const targetInstId = req.institutionId || req.institution?._id || req.institution || instId;
        if (req.body.promotionId || req.body.couponCode) {
            const promo = req.body.promotionId 
                ? await Promotion.findOne({ _id: req.body.promotionId, institution: targetInstId })
                : await Promotion.findOne({ institution: targetInstId, code: req.body.couponCode.trim().toUpperCase() });

            if (promo) {
                const eligibility = await promotionService.checkEligibility(promo, req.user, amount, req.body.packageId);
                if (eligibility.eligible) {
                    const benefit = promotionService.calculateBenefit(promo, amount, rate);
                    rate = benefit.effectiveRate;
                    appliedPromotion = {
                        _id: promo._id,
                        name: promo.name,
                        type: promo.type,
                        code: promo.code,
                        benefit
                    };
                }
            }
        }

        // Default to monthly if not specified, for backward compatibility
        const period = periodicity || 'monthly';
        const start = startDate || new Date();
        const amortType = amortizationType || 'price';

        const simulation = simulationService.calculateSimulation(amount, term, rate, period, start, amortType);

        if (appliedPromotion) {
            simulation.summary.promotion = appliedPromotion;
            simulation.summary.promotionalBonus = appliedPromotion.benefit.estimatedBonus;
            simulation.summary.interestSavings = appliedPromotion.benefit.discountRateAmount;
        }

        if (appliedPackage) {
            simulation.summary.package = appliedPackage;
        }

        // Se for um cliente a fazer simulação, notificar proprietário + atualizar painel em tempo real
        if (req.user?.role === 'client') {
            const simInstId = req.institutionId || req.institution?._id || req.user?.institution?._id || req.user?.institution;
            if (simInstId) {
                notifyInstitutionActivity({
                    institutionId: simInstId,
                    eventType: 'credit_simulated',
                    notificationType: 'general',
                    title: 'Nova Simulação de Crédito',
                    message: `O cliente ${req.user.name} simulou um crédito de ${Number(amount || 0).toLocaleString()} MT (${term} ${periodicity === 'daily' ? 'dias' : 'meses'}).`,
                    link: '/loans',
                    client: req.user,
                    detailsRows: [
                        { label: 'Cliente', value: req.user.name },
                        { label: 'Telefone', value: req.user.phone || '—' },
                        { label: 'Montante Simulado', value: `${Number(amount || 0).toLocaleString()} MT` },
                        { label: 'Prazo', value: `${term} (${periodicity || 'monthly'})` },
                    ],
                });
            }
        }

        res.json({
            success: true,
            data: simulation.summary,
            schedule: simulation.schedule
        });
    } catch (error) {
        console.error('Simulate Error:', error);
        res.status(500).json({
            success: false,
            message: 'Erro ao simular crédito',
            error: error.message
        });
    }
});

// @route   POST /api/credits/simulate/pdf
// @desc    Gerar PDF da simulação
// @access  Private
router.post('/simulate/pdf', protect, async (req, res) => {
    try {
        const { amount, term, interestRate, periodicity, startDate, clientName, template, amortizationType } = req.body;

        if (!amount || !term) {
            return res.status(400).json({ success: false, message: 'Dados incompletos' });
        }

        const rate = interestRate || req.institution.settings?.interestRates?.default || 10;
        const period = periodicity || 'monthly';
        const start = startDate || new Date();
        const amortType = amortizationType || 'price';

        // Usar o serviço para garantir que os cálculos batem com a tela
        const simulation = simulationService.calculateSimulation(amount, term, rate, period, start, amortType);

        // Incluir metadados para o PDF
        simulation.summary.clientName = clientName;
        simulation.summary.template = template;

        const pdfBuffer = await contractService.generateSimulationPDF(simulation.summary, req.user);

        res.set({
            'Content-Type': 'application/pdf',
            'Content-Length': pdfBuffer.length,
            'Content-Disposition': `attachment; filename="simulacao-${Date.now()}.pdf"`
        });

        res.send(pdfBuffer);

    } catch (error) {
        console.error("Erro ao gerar PDF de simulação:", error);
        res.status(500).json({ success: false, message: 'Erro ao gerar PDF' });
    }
});

// @route   POST /api/credits/request
// @desc    Solicitar crédito
// @access  Private (Agent/Client)
router.post('/request', protect, auditAction('Credit', 'request', 'medium'), creditRequestValidation, validate, async (req, res) => {
    try {
        // Validar permissão para criar crédito (cliente solicitando para si ou staff com 'creditos.create')
        const canCreate = req.user.role === 'client' ||
            req.user.role === 'super_admin' ||
            await checkUserPermission(req.user, 'creditos.create');

        if (!canCreate) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado. O seu perfil não tem permissão para submeter solicitações de crédito.'
            });
        }

        const {
            amount,
            term,
            purpose,
            collateral,
            clientId,
            periodicity,
            interestRate,
            amortizationType,
            isPEP,
            disbursementMethod: reqDisbMethod,
            disbursementAccount: reqDisbAccount,
            bankDetails: reqBankDetails
        } = req.body;

        // Se um clientId for passado por staff autorizado, usamos ele. Caso contrário, usamos o req.user._id
        const staffCreatorRoles = ['agent', 'representative', 'manager', 'owner', 'admin', 'supervisor', 'super_admin'];
        const effectiveClientId = (staffCreatorRoles.includes(req.user.role) && clientId) ? clientId : req.user._id;
        const client = await User.findById(effectiveClientId);

        if (!client) {
            return res.status(404).json({ success: false, message: 'Cliente não encontrado' });
        }

        // Garantir que staff só submete pedidos para clientes da sua instituição
        const reqInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
        if (req.user.role !== 'super_admin' && client.institution && reqInstId && client.institution.toString() !== reqInstId) {
            return res.status(403).json({ success: false, message: 'Acesso negado a cliente de outra instituição' });
        }

        // Bloqueio rigoroso de elegibilidade facial (BI ↔ Foto do Cliente)
        const identityCheck = await evaluateClientIdentityEligibility(client._id);
        if (identityCheck.status === 'mismatch') {
            return res.status(403).json({
                success: false,
                code: identityCheck.code,
                message: identityCheck.reason,
                identityEligibility: identityCheck
            });
        }
        if (req.user.role === 'client' && !identityCheck.eligible) {
            return res.status(403).json({
                success: false,
                code: identityCheck.code,
                message: identityCheck.reason,
                identityEligibility: identityCheck
            });
        }

        // Validar documentos obrigatórios e elegibilidade KYC do cliente
        const REQUIRED_DOC_TYPES = ['identity_card', 'identity_back', 'nuit', 'residence_proof', 'income_proof', 'selfie'];
        const userDocs = await Document.find({
            client: client._id,
            type: { $in: REQUIRED_DOC_TYPES },
            $or: [
                { isVerified: true },
                { rejectionReason: { $exists: false } },
                { rejectionReason: null },
                { rejectionReason: '' }
            ]
        });

        const submittedTypes = new Set(userDocs.map(d => d.type));
        const missing = REQUIRED_DOC_TYPES.filter(t => !submittedTypes.has(t));
        const allVerifiedDocs = userDocs.filter(d => d.isVerified).length >= REQUIRED_DOC_TYPES.length;

        if (req.user.role === 'client') {
            if (missing.length > 0) {
                return res.status(403).json({
                    success: false,
                    message: 'É necessário submeter todos os documentos obrigatórios antes de solicitar crédito.',
                    missingDocuments: missing
                });
            }

            if (!client.isVerified && !allVerifiedDocs) {
                return res.status(403).json({
                    success: false,
                    message: 'A sua documentação e perfil encontram-se em análise. Aguarde a validação pela instituição antes de submeter o pedido de crédito.'
                });
            }
        } else if (!client.isVerified && !allVerifiedDocs && missing.length > 0 && req.body.skipKycCheck !== true) {
            return res.status(400).json({
                success: false,
                message: 'O cliente ainda não possui documentação KYC completa nem verificação activa.',
                missingDocuments: missing
            });
        }

        // Resolver instituição e validar limites min/max e limite progressivo do cliente
        let targetInstId = req.institutionId || req.institution?._id || req.institution || client.institution;
        if (targetInstId && typeof targetInstId === 'object' && targetInstId._id) {
            targetInstId = targetInstId._id;
        }
        let instObj = targetInstId ? await Institution.findById(targetInstId).catch(() => null) : null;
        if (!instObj) {
            instObj = await Institution.findOne({ isActive: true }) || await Institution.findOne();
        }

        const simConfig = instObj?.settings?.creditSimulator;
        const minAllowed = simConfig?.minAmount || instObj?.settings?.loanLimits?.min || 100;
        const parsedAmount = parseFloat(amount);
        if (parsedAmount < minAllowed) {
            return res.status(400).json({
                success: false,
                message: `O montante mínimo permitido pela instituição é ${minAllowed.toLocaleString('pt-MZ')} MT.`
            });
        }

        const clientEffectiveLimit = await getClientEffectiveLimit(client, instObj);
        if (req.user.role === 'client' && parsedAmount > clientEffectiveLimit) {
            return res.status(403).json({
                success: false,
                message: `O valor solicitado (${parsedAmount.toLocaleString('pt-MZ')} MT) excede o seu limite de crédito autorizado (${clientEffectiveLimit.toLocaleString('pt-MZ')} MT).`
            });
        }

        const numTerm = parseInt(term, 10);
        if (req.user.role === 'client' && [15, 21, 30].includes(numTerm)) {
            const simTerms = simConfig?.terms || [];
            const foundTerm = simTerms.find(t => Number(t.days) === numTerm);
            if (foundTerm && !foundTerm.active) {
                return res.status(400).json({
                    success: false,
                    message: `O prazo de ${numTerm} dias não está ativo para solicitação nesta instituição.`
                });
            }
        }

        // Verificar se cliente tem pedidos em curso ou créditos activos/em atraso (prevenção de duplicados)
        const existingOpenCredits = await Credit.find({
            client: effectiveClientId,
            status: { $in: ['pending', 'submitted', 'under_analysis', 'under_review', 'waiting_documents', 'awaiting_correction', 'recommended', 'approved', 'active', 'overdue', 'defaulted'] }
        });

        if (existingOpenCredits.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'O cliente já possui um pedido de crédito em curso ou um crédito activo/em atraso.'
            });
        }

        // Actualizar Garante no perfil caso tenha sido submetido no pedido
        if (req.body.guarantor && req.body.guarantor.name) {
            client.guarantor = {
                ...client.guarantor,
                name: req.body.guarantor.name,
                documentNumber: req.body.guarantor.documentNumber,
                phone: req.body.guarantor.phone,
                relationship: req.body.guarantor.relationship || 'Outro'
            };
            await client.save();
        }

        // Validação de Garantia Obrigatória
        const guaranteeSettings = req.institution.settings?.guaranteeSettings;
        if (guaranteeSettings && guaranteeSettings.isRequired) {
            if (!client.guarantor || !client.guarantor.name || !client.guarantor.documentNumber) {
                return res.status(400).json({
                    success: false,
                    message: 'Este produto de crédito exige garantia. Por favor, adicione as informações de um Garante no seu perfil antes de solicitar o crédito.'
                });
            }
            
            // Validar documentos obrigatórios do garante se definidos
            if (guaranteeSettings.requiredDocuments && guaranteeSettings.requiredDocuments.length > 0) {
                const hasDocs = client.guarantor.documents && client.guarantor.documents.length >= guaranteeSettings.requiredDocuments.length;
                if (!hasDocs) {
                    return res.status(400).json({
                        success: false,
                        message: 'Faltam documentos obrigatórios do Garante exigidos por esta instituição.'
                    });
                }
            }
        }

        // Calcular Confiança Automática
        const allClientCredits = await Credit.find({ client: effectiveClientId });
        const confidenceData = await calculateConfidence(client, allClientCredits);

        const instId = req.institutionId || req.institution?._id || req.institution || client.institution;
        const simTermCfg = simConfig?.terms?.find(t => Number(t.days) === numTerm);
        const defaultInstitutionRate = simTermCfg?.interestRate ?? instObj?.settings?.interestRates?.default ?? req.institution?.settings?.interestRates?.default ?? 15;
        // Clientes nunca podem sobrepor a taxa de juro manualmente
        let effectiveRate = req.user.role === 'client'
            ? defaultInstitutionRate
            : (interestRate !== undefined && interestRate !== null ? Number(interestRate) : defaultInstitutionRate);
        let appliedPromo = null;
        let appliedPackage = null;
        const normalizedCoupon = req.body.couponCode ? req.body.couponCode.trim().toUpperCase() : null;

        // Pacote comercial
        if (req.body.packageId) {
            const pkg = await CreditPackage.findOne({ _id: req.body.packageId, institution: instId, status: 'active' });
            if (pkg) {
                appliedPackage = pkg;
                effectiveRate = pkg.interestRate;
            }
        }

        // Promoção / Cupom
        if (req.body.promotionId || normalizedCoupon) {
            const promo = req.body.promotionId 
                ? await Promotion.findOne({ _id: req.body.promotionId, institution: instId })
                : await Promotion.findOne({ institution: instId, code: normalizedCoupon });

            if (promo) {
                const eligibility = await promotionService.checkEligibility(promo, client, amount, req.body.packageId);
                if (eligibility.eligible) {
                    appliedPromo = promo;
                    const benefit = promotionService.calculateBenefit(promo, amount, effectiveRate);
                    effectiveRate = benefit.effectiveRate;
                }
            }
        }

        const rawMethod = reqDisbMethod ? String(reqDisbMethod).trim().toLowerCase() : 'mpesa';
        const chosenPrefMethod = ALLOWED_DISBURSEMENT_METHODS.includes(rawMethod) ? rawMethod : 'mpesa';
        const chosenPrefAccount = String(reqDisbAccount || reqBankDetails?.accountNumber || client.phone || '').trim();
        const normalizedBankDetails = reqBankDetails && typeof reqBankDetails === 'object'
            ? {
                bankName: reqBankDetails.bankName || chosenPrefMethod,
                accountNumber: reqBankDetails.accountNumber || chosenPrefAccount,
                accountHolder: reqBankDetails.accountHolder || client.name || ''
            }
            : {
                bankName: chosenPrefMethod,
                accountNumber: chosenPrefAccount,
                accountHolder: client.name || ''
            };

        const credit = await Credit.create({
            client: effectiveClientId,
            institution: instId,
            agent: ['agent', 'representative'].includes(req.user.role) ? req.user._id : client.registeredBy || undefined,
            createdBy: req.user._id,
            amount: parsedAmount,
            term: numTerm,
            periodicity: periodicity || ([15, 21, 30].includes(numTerm) ? 'daily' : 'monthly'),
            amortizationType: amortizationType || simConfig?.calculationMethod || 'price',
            interestRate: effectiveRate,
            purpose,
            collateral,
            disbursementMethod: chosenPrefMethod,
            disbursementAccount: chosenPrefAccount,
            bankDetails: normalizedBankDetails,
            isPEP: Boolean(isPEP ?? client.isPEP),
            promotion: appliedPromo?._id,
            creditPackage: appliedPackage?._id,
            couponCode: appliedPromo?.code || normalizedCoupon,
            status: 'pending',
            currentStage: 'submission',
            confidenceAnalysis: confidenceData,
            workflowHistory: [{
                stage: 'submission',
                action: 'submitted',
                performedBy: req.user._id,
                comment: appliedPromo 
                    ? `Solicitação submetida com promoção "${appliedPromo.name}" (Taxa: ${effectiveRate}%).` 
                    : 'Solicitação submetida via Onboarding Premium.'
            }]
        });

        // Aplicar benefício e bónus da campanha se aplicável
        if (appliedPromo) {
            await promotionService.applyPromotionToCredit(credit, client, appliedPromo._id, normalizedCoupon);
        }

        // -----------------------------------------------------
        // Enviar Notificações e Emails
        // -----------------------------------------------------
        try {
            const targetInstId = req.institutionId || req.institution?._id || req.institution || credit.institution;

            // Notificação In-App + Push para o Cliente
            await createSafeNotification({
                user: credit.client,
                institution: targetInstId,
                type: 'credit_requested',
                title: 'Solicitação de Crédito Recebida',
                message: `O seu pedido de crédito de ${Number(credit.amount || 0).toLocaleString()} MT foi submetido e encontra-se em análise.`,
                metadata: { creditId: String(credit._id), loanNumber: credit.loanNumber }
            });

            // Email para o Cliente
            await emailService.sendCreditRequestClient(client, credit);

            // Obter os proprietários/gestores e a instituição
            const [managers, currentInst] = await Promise.all([
                User.find({ institution: targetInstId, role: { $in: ['owner', 'manager'] } }),
                Institution.findById(targetInstId)
            ]);

            // Email e Notificação para cada proprietário/gestor e destinatários de alertas configurados
            const sentEmails = new Set();
            for (const manager of managers) {
                await createSafeNotification({
                    user: manager._id,
                    institution: targetInstId,
                    type: 'credit_requested',
                    title: 'Nova Solicitação de Crédito',
                    message: `${client?.name || 'Cliente'} solicitou um crédito de ${Number(credit.amount || 0).toLocaleString()} MT.`,
                    metadata: { creditId: String(credit._id), link: `/loans/${credit._id}` }
                });
                if (manager.email && !sentEmails.has(manager.email)) {
                    sentEmails.add(manager.email);
                    await emailService.sendCreditRequestOwner(manager.email, client, credit, currentInst);
                }
            }
            // Se nenhum gestor tiver email, mas houver destinatários configurados na instituição
            if (sentEmails.size === 0 && currentInst) {
                await emailService.sendCreditRequestOwner(null, client, credit, currentInst);
            }
            // Garantir envio também para o Email de Contato configurado na instituição se ainda não recebeu
            if (currentInst?.email && !sentEmails.has(currentInst.email)) {
                sentEmails.add(currentInst.email);
                await emailService.sendCreditRequestOwner(currentInst.email, client, credit, currentInst);
            }
            emitInstitutionRealtimeEvent(targetInstId, {
                eventType: 'credit_requested',
                title: 'Nova Solicitação de Crédito',
                message: `${client?.name || 'Cliente'} solicitou um crédito de ${Number(credit.amount || 0).toLocaleString()} MT.`,
                link: `/loans/${credit._id}`,
                clientId: client?._id?.toString() || null,
                creditId: credit._id?.toString() || null,
                timestamp: new Date().toISOString(),
            });
            console.log(`[Notification] Sent notifications for Credit Request ${credit._id}`);
        } catch (notifErr) {
            console.error('[Notification] Error sending credit request notifications:', notifErr.message);
        }

        res.status(201).json({
            success: true,
            message: 'Solicitação de crédito enviada com sucesso',
            data: {
                credit
            }
        });
    } catch (error) {
        import('fs').then(fs => fs.appendFileSync('error_log.txt', new Date().toISOString() + '\\n' + error.stack + '\\n\\n'));
        res.status(500).json({
            success: false,
            message: 'Erro ao solicitar crédito: ' + error.message,
            error: error.message
        });
    }
});

// @route   GET /api/credits
// @desc    Listar créditos
// @access  Private
router.get('/', protect, async (req, res) => {
    try {
        const { status, page = 1, limit = 10 } = req.query;

        let query = {};
        const instId = req.institutionId || req.institution?._id;
        if (instId) {
            query.institution = instId;
        } else if (req.user.role !== 'super_admin') {
            return res.status(400).json({ success: false, message: 'Instituição não identificada' });
        }

        // Se for cliente, só pode ver seus próprios créditos
        if (req.user.role === 'client') {
            query.client = req.user._id;
        }

        // Filtrar por status
        if (status) {
            query.status = status;
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const credits = await Credit.find(query)
            .populate('client', 'name email phone')
            .populate('approvedBy', 'name')
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip(skip);

        const creditIds = credits.map(c => c._id);
        const contracts = creditIds.length > 0
            ? await Contract.find({ credit: { $in: creditIds } })
                .select('credit contractNumber status fileUrl signedAt')
                .lean()
            : [];
        const contractMap = contracts.reduce((acc, ct) => {
            acc[ct.credit.toString()] = ct;
            return acc;
        }, {});

        const creditsWithContracts = credits.map(c => ({
            ...c.toObject(),
            contract: contractMap[c._id.toString()] || null
        }));

        const total = await Credit.countDocuments(query);

        res.json({
            success: true,
            data: {
                credits: creditsWithContracts,
                pagination: {
                    total,
                    page: parseInt(page),
                    pages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar créditos',
            error: error.message
        });
    }
});

// @route   GET /api/credits/overdue
// @desc    Créditos com prestações vencidas ou a vencer hoje (carteira de cobranças)
// @access  Private (Staff). Agentes/representantes só veem os créditos que lhes estão atribuídos.
// NOTA: tem de estar declarada antes de GET /:id
router.get('/overdue', protect, async (req, res) => {
    try {
        if (req.user.role === 'client') {
            return res.status(403).json({ success: false, message: 'Acesso negado' });
        }

        const endOfToday = new Date();
        endOfToday.setHours(23, 59, 59, 999);

        const installments = await Installment.find({
            institution: req.institutionId || req.institution?._id || req.institution,
            status: { $in: ['pending', 'overdue', 'partially_paid'] },
            dueDate: { $lte: endOfToday }
        }).sort({ dueDate: 1 });

        // Agrupar prestações por crédito
        const byCredit = new Map();
        for (const inst of installments) {
            const key = inst.credit.toString();
            const outstanding = Math.max((inst.totalAmount || 0) - (inst.paidAmount || 0), 0);
            if (outstanding <= 0) continue;

            if (!byCredit.has(key)) {
                byCredit.set(key, {
                    amountDue: 0,
                    overdueInstallments: 0,
                    nextInstallmentId: inst._id, // a mais antiga (ordenado por dueDate)
                    oldestDueDate: inst.dueDate
                });
            }
            const entry = byCredit.get(key);
            entry.amountDue += outstanding;
            entry.overdueInstallments += 1;
        }

        const creditQuery = {
            _id: { $in: [...byCredit.keys()] },
            institution: req.institutionId || req.institution?._id || req.institution,
            status: { $in: ['disbursed', 'active', 'overdue', 'restructured'] }
        };
        if (['agent', 'representative'].includes(req.user.role)) {
            creditQuery.agent = req.user._id;
        }

        const credits = await Credit.find(creditQuery)
            .populate('client', 'name phone')
            .lean();

        const today = new Date();
        const result = credits
            .map(c => {
                const info = byCredit.get(c._id.toString());
                const daysPastDue = Math.max(Math.floor((today - new Date(info.oldestDueDate)) / 86400000), 0);
                return { ...c, ...info, amountDue: Math.round(info.amountDue * 100) / 100, daysPastDue };
            })
            .sort((a, b) => b.daysPastDue - a.daysPastDue);

        res.json({ success: true, data: { credits: result, total: result.length } });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar cobranças',
            error: error.message
        });
    }
});

// @route   GET /api/credits/cash-balance
// @desc    Obter saldo disponível em caixa da instituição para validação de crédito
// @access  Private
router.get('/cash-balance', protect, async (req, res) => {
    try {
        const institutionId = req.institutionId || req.user?.institution?._id || req.user.institution;
        const balance = institutionId ? await cashflowService.getCurrentBalance(institutionId) : 0;
        res.json({
            success: true,
            data: {
                balance: Number(balance) || 0
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao obter saldo disponível em caixa',
            error: error.message
        });
    }
});

// Helpers de formatação e população para detalhes e histórico de correcções
const populateCredit = (creditId) => Credit.findById(creditId)
    .populate('client', 'name email phone identityDocument address')
    .populate('approvedBy', 'name')
    .populate('disbursementProof.uploadedBy', 'name')
    .populate('workflowHistory.performedBy', 'name role')
    .populate('correctionRequest.requestedBy', 'name')
    .populate('correctionRequest.resolvedBy', 'name')
    .populate({
        path: 'installments',
        options: { sort: { installmentNumber: 1 } }
    });

const buildCreditPermissions = async (user, credit) => {
    if (!user || !credit) return null;
    const [hasAnalyzePerm, hasRecommendPerm, hasApprovePerm, approvalSeg, disbSeg] = await Promise.all([
        checkUserPermission(user, 'creditos.analyze'),
        checkUserPermission(user, 'creditos.recommend'),
        checkUserPermission(user, 'creditos.approve'),
        evaluateSegregationForUser(user, credit),
        evaluateDisbursementSegregation(user, credit)
    ]);
    const hasDisbursementCheckerRole = ['manager', 'owner', 'super_admin', 'financial', 'admin'].includes(user.role);

    return {
        canAnalyze: hasAnalyzePerm,
        canRecommend: hasRecommendPerm,
        canApprove: hasApprovePerm && approvalSeg.allowed,
        approvalBlockedBySegregation: hasApprovePerm && !approvalSeg.allowed,
        approvalSegregationReason: approvalSeg.message || null,
        approvalOverrideReason: approvalSeg.overrideReason || null,
        canAuthorizeDisbursement: hasDisbursementCheckerRole && disbSeg.allowed,
        disbursementBlockedBySegregation: hasDisbursementCheckerRole && !disbSeg.allowed,
        disbursementOverrideReason: disbSeg.overrideReason || null,
        mpesaB2cConfigured: mpesaService.isConfigured()
    };
};

const formatCurrencyPT = (val) => {
    if (val === null || val === undefined || isNaN(Number(val))) return '0,00 MT';
    return `${Number(val).toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;
};

const formatDatePT = (dateVal) => {
    if (!dateVal) return 'Não definida';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return 'Não definida';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}/${d.getFullYear()}`;
};

const toDateKey = (dateVal) => {
    if (!dateVal) return '';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
};

const PERIODICITY_PT = {
    monthly: 'Mensal',
    biweekly: 'Quinzenal',
    weekly: 'Semanal',
    daily: 'Diário'
};

const AMORTIZATION_PT = {
    price: 'Price (Parcelas Fixas)',
    sac: 'SAC (Amortização Constante)',
    simples: 'Juros Simples',
    composto: 'Juros Compostos',
    flat: 'Taxa Plana (Flat)'
};

const COLLATERAL_PT = {
    vehicle: 'Veículo',
    real_estate: 'Imóvel',
    guarantor: 'Fiador',
    equipment: 'Equipamento',
    other: 'Outro Bem'
};

const PRE_APPROVAL_STATUSES = [
    'pending',
    'submitted',
    'under_analysis',
    'under_review',
    'waiting_documents',
    'awaiting_correction',
    'recommended'
];

const handleEvidenceUpload = (req, res, next) => {
    uploadCorrectionEvidence.single('evidence')(req, res, (err) => {
        if (err) {
            return res.status(400).json({ success: false, message: err.message || 'Erro ao carregar ficheiro de evidência.' });
        }
        next();
    });
};

const DISBURSEMENT_CHANNEL_LABELS = {
    mpesa: 'M-Pesa',
    emola: 'e-Mola',
    mkesh: 'mKesh',
    visa: 'VISA',
    bank_transfer: 'Transferência Bancária',
    cash: 'Dinheiro',
    cheque: 'Cheque'
};

const ALLOWED_DISBURSEMENT_METHODS = Object.keys(DISBURSEMENT_CHANNEL_LABELS);

const handleDisbursementProofUpload = (req, res, next) => {
    uploadDisbursementProof.single('proof')(req, res, (err) => {
        if (err) {
            return res.status(400).json({ success: false, message: err.message || 'Erro ao carregar o comprovativo de desembolso.' });
        }
        next();
    });
};

const handleSignedContractUpload = (req, res, next) => {
    uploadSignedContract.single('contractFile')(req, res, (err) => {
        if (err) {
            return res.status(400).json({ success: false, message: err.message || 'Erro ao carregar o contrato assinado.' });
        }
        next();
    });
};

// @route   GET /api/credits/:id
// @desc    Obter detalhes de crédito
// @access  Private
router.get('/:id', protect, async (req, res) => {
    try {
        const credit = await populateCredit(req.params.id);

        if (!credit) {
            return res.status(404).json({
                success: false,
                message: 'Crédito não encontrado'
            });
        }
        if (!ensureSameCreditInstitution(credit, req, res)) return;

        // Verificar permissão
        const currentInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
        const creditInstId = (credit.institution?._id || credit.institution || '').toString();
        const isSameInstitution = req.user.role === 'super_admin' || (creditInstId && currentInstId && creditInstId === currentInstId);
        const isOwnCredit = req.user.role === 'client' && credit.client._id.toString() === req.user._id.toString();

        if (!isSameInstitution || (req.user.role === 'client' && !isOwnCredit)) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado'
            });
        }

        const [permissions, identityEligibility] = await Promise.all([
            buildCreditPermissions(req.user, credit),
            evaluateClientIdentityEligibility(credit.client?._id || credit.client)
        ]);
        res.json({
            success: true,
            data: {
                credit,
                permissions,
                identityEligibility
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao obter crédito',
            error: error.message
        });
    }
});

const resolveCreditFromReq = async (req) => Credit.findById(req.params.id);
const resolveAmountFromReq = async (req) => {
    const credit = await Credit.findById(req.params.id);
    return req.body.approvedAmount || (credit ? credit.amount : 0);
};

const ensureSameCreditInstitution = (credit, req, res) => {
    const currentInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
    const creditInstId = (credit.institution?._id || credit.institution || '').toString();
    if (req.user.role !== 'super_admin' && (!creditInstId || creditInstId !== currentInstId)) {
        res.status(403).json({ success: false, message: 'Acesso negado a crédito de outra instituição.' });
        return false;
    }
    return true;
};

// @route   PUT /api/credits/:id/analyze
// @desc    Registar análise de crédito
// @access  Private
router.put('/:id/analyze', protect, requirePermission('creditos.analyze'), auditAction('Credit', 'analyze', 'medium'), async (req, res) => {
    try {
        const { riskNotes, recommendedAmount } = req.body;
        const credit = await Credit.findById(req.params.id);
        if (!credit) return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        if (!ensureSameCreditInstitution(credit, req, res)) return;

        if (!['pending', 'submitted', 'under_review', 'waiting_documents'].includes(credit.status)) {
            return res.status(400).json({ success: false, message: 'Este crédito já saiu da etapa inicial para análise.' });
        }

        credit.status = 'under_analysis';
        credit.currentStage = 'analysis';
        credit.analyzedBy = req.user._id;
        credit.analyzedAt = new Date();
        if (!credit.makerChecker) credit.makerChecker = {};
        credit.makerChecker.analyzedBy = req.user._id;
        credit.makerChecker.analyzedAt = new Date();

        credit.workflowHistory.push({
            stage: 'analysis',
            action: 'analyzed',
            performedBy: req.user._id,
            comment: riskNotes || `Análise concluída. Valor recomendado: ${recommendedAmount || credit.amount} MT`
        });

        await credit.save();
        const populated = await populateCredit(credit._id);
        const permissions = await buildCreditPermissions(req.user, populated);
        res.json({ success: true, message: 'Análise de crédito registada com sucesso', data: { credit: populated, permissions } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao registar análise', error: error.message });
    }
});

// @route   PUT /api/credits/:id/request-correction
// @desc    Solicitar correcção e alterar estado para Aguarda Correcção
// @access  Private
router.put(
    '/:id/request-correction',
    protect,
    authorize('owner', 'manager', 'admin', 'super_admin', 'supervisor', 'analyst', 'approver', 'agent'),
    auditAction('Credit', 'request_correction', 'medium'),
    async (req, res) => {
        try {
            const { reason, deadline } = req.body;
            const credit = await Credit.findById(req.params.id);
            if (!credit) {
                return res.status(404).json({ success: false, message: 'Crédito não encontrado.' });
            }

            const currentInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
            const creditInstId = (credit.institution?._id || credit.institution || '').toString();
            if (req.user.role !== 'super_admin' && (!creditInstId || creditInstId !== currentInstId)) {
                return res.status(403).json({ success: false, message: 'Acesso negado.' });
            }

            const allowedBeforeCorrection = ['pending', 'submitted', 'under_analysis', 'under_review', 'waiting_documents', 'recommended'];
            if (!allowedBeforeCorrection.includes(credit.status)) {
                return res.status(400).json({
                    success: false,
                    message: 'Só é possível solicitar correcção em processos antes da aprovação/desembolso.'
                });
            }

            if (!reason || !String(reason).trim()) {
                return res.status(400).json({ success: false, message: 'O motivo do pedido de correcção é obrigatório.' });
            }

            const parsedDeadline = deadline ? new Date(deadline) : null;
            if (!parsedDeadline || isNaN(parsedDeadline.getTime())) {
                return res.status(400).json({ success: false, message: 'O prazo limite para correcção é obrigatório e deve ser uma data válida.' });
            }

            const previousStatus = credit.status;
            const now = new Date();
            credit.status = 'awaiting_correction';
            credit.currentStage = 'awaiting_correction';
            credit.correctionRequest = {
                reason: String(reason).trim(),
                deadline: parsedDeadline,
                requestedBy: req.user._id,
                requestedAt: now,
                previousStatus
            };

            credit.workflowHistory.push({
                stage: 'awaiting_correction',
                action: 'correction_requested',
                performedBy: req.user._id,
                timestamp: now,
                comment: String(reason).trim(),
                reason: String(reason).trim(),
                deadline: parsedDeadline
            });

            await credit.save();
            await createSafeNotification({
                user: credit.client,
                institution: credit.institution,
                type: 'credit_correction',
                title: 'Correcção Solicitada no Crédito',
                message: `Foi solicitada uma correcção no seu processo de crédito (${String(reason).trim()}) até ${formatDatePT(parsedDeadline)}.`,
                metadata: { creditId: String(credit._id), deadline: parsedDeadline.toISOString() }
            });
            const populated = await populateCredit(credit._id);
            const permissions = await buildCreditPermissions(req.user, populated);
            res.json({
                success: true,
                message: 'Pedido de correcção registado. O estado foi alterado para Aguarda Correcção.',
                data: { credit: populated, permissions }
            });
        } catch (error) {
            res.status(500).json({ success: false, message: 'Erro ao solicitar correcção', error: error.message });
        }
    }
);

// @route   PUT /api/credits/:id/apply-correction
// @desc    Registar correcção com trilha de auditoria (campo, antigo/novo, motivo, evidência, confirmação do cliente)
// @access  Private
router.put(
    '/:id/apply-correction',
    protect,
    authorize('owner', 'manager', 'admin', 'super_admin', 'supervisor', 'analyst', 'approver', 'agent'),
    handleEvidenceUpload,
    auditAction('Credit', 'apply_correction', 'high'),
    async (req, res) => {
        try {
            const credit = await Credit.findById(req.params.id);
            if (!credit) {
                return res.status(404).json({ success: false, message: 'Crédito não encontrado.' });
            }

            const currentInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
            const creditInstId = (credit.institution?._id || credit.institution || '').toString();
            if (req.user.role !== 'super_admin' && (!creditInstId || creditInstId !== currentInstId)) {
                return res.status(403).json({ success: false, message: 'Acesso negado.' });
            }

            if (!PRE_APPROVAL_STATUSES.includes(credit.status)) {
                return res.status(400).json({
                    success: false,
                    message: 'Processos já aprovados ou desembolsados não podem ser alterados directamente; utilize adenda contratual ou reestruturação.'
                });
            }

            const {
                reason,
                clientConfirmed,
                clientConfirmationNote,
                amount,
                interestRate,
                term,
                periodicity,
                amortizationType,
                firstDueDate,
                endDate,
                purpose,
                notes,
                collateral
            } = req.body;

            if (!reason || !String(reason).trim()) {
                return res.status(400).json({ success: false, message: 'O motivo da correcção é obrigatório.' });
            }

            const changes = [];
            let financialConditionsChanged = false;

            // 1. Montante
            if (amount !== undefined && amount !== '') {
                const parsedAmount = Number(amount);
                if (isNaN(parsedAmount) || parsedAmount < 100) {
                    return res.status(400).json({ success: false, message: 'O valor do crédito deve ser de pelo menos 100 MT.' });
                }
                if (parsedAmount !== Number(credit.amount)) {
                    changes.push({
                        field: 'amount',
                        fieldLabel: 'Valor do Crédito',
                        oldValue: formatCurrencyPT(credit.amount),
                        newValue: formatCurrencyPT(parsedAmount)
                    });
                    credit.amount = parsedAmount;
                    financialConditionsChanged = true;
                }
            }

            // 2. Taxa de Juros
            if (interestRate !== undefined && interestRate !== '') {
                const parsedRate = Number(interestRate);
                if (isNaN(parsedRate) || parsedRate < 0) {
                    return res.status(400).json({ success: false, message: 'A taxa de juros não pode ser negativa.' });
                }
                if (parsedRate !== Number(credit.interestRate)) {
                    changes.push({
                        field: 'interestRate',
                        fieldLabel: 'Taxa de Juros',
                        oldValue: `${credit.interestRate}%`,
                        newValue: `${parsedRate}%`
                    });
                    credit.interestRate = parsedRate;
                    financialConditionsChanged = true;
                }
            }

            // 3. Prazo
            if (term !== undefined && term !== '') {
                const parsedTerm = parseInt(term, 10);
                if (isNaN(parsedTerm) || parsedTerm < 1 || parsedTerm > 365) {
                    return res.status(400).json({ success: false, message: 'O prazo deve estar entre 1 e 365 períodos.' });
                }
                if (parsedTerm !== Number(credit.term)) {
                    changes.push({
                        field: 'term',
                        fieldLabel: 'Prazo Total',
                        oldValue: `${credit.term} períodos`,
                        newValue: `${parsedTerm} períodos`
                    });
                    credit.term = parsedTerm;
                    financialConditionsChanged = true;
                }
            }

            // 4. Periodicidade
            if (periodicity !== undefined && periodicity !== '') {
                if (!['daily', 'weekly', 'biweekly', 'monthly'].includes(periodicity)) {
                    return res.status(400).json({ success: false, message: 'Periodicidade inválida.' });
                }
                if (periodicity !== credit.periodicity) {
                    changes.push({
                        field: 'periodicity',
                        fieldLabel: 'Periodicidade de Pagamento',
                        oldValue: PERIODICITY_PT[credit.periodicity] || credit.periodicity,
                        newValue: PERIODICITY_PT[periodicity] || periodicity
                    });
                    credit.periodicity = periodicity;
                    financialConditionsChanged = true;
                }
            }

            // 5. Tipo de Amortização
            if (amortizationType !== undefined && amortizationType !== '') {
                if (!['price', 'sac', 'simples', 'composto', 'flat'].includes(amortizationType)) {
                    return res.status(400).json({ success: false, message: 'Tipo de amortização inválido.' });
                }
                if (amortizationType !== credit.amortizationType) {
                    changes.push({
                        field: 'amortizationType',
                        fieldLabel: 'Tipo de Amortização',
                        oldValue: AMORTIZATION_PT[credit.amortizationType] || credit.amortizationType,
                        newValue: AMORTIZATION_PT[amortizationType] || amortizationType
                    });
                    credit.amortizationType = amortizationType;
                    financialConditionsChanged = true;
                }
            }

            // 6. Data do Primeiro Vencimento
            if (firstDueDate !== undefined && firstDueDate !== '') {
                const parsedFirst = new Date(firstDueDate);
                if (isNaN(parsedFirst.getTime())) {
                    return res.status(400).json({ success: false, message: 'Data do primeiro vencimento inválida.' });
                }
                if (toDateKey(parsedFirst) !== toDateKey(credit.firstDueDate)) {
                    changes.push({
                        field: 'firstDueDate',
                        fieldLabel: 'Data do Primeiro Vencimento',
                        oldValue: formatDatePT(credit.firstDueDate),
                        newValue: formatDatePT(parsedFirst)
                    });
                    credit.firstDueDate = parsedFirst;
                    financialConditionsChanged = true;
                }
            }

            // 7. Data Prevista de Liquidação
            if (endDate !== undefined && endDate !== '') {
                const parsedEnd = new Date(endDate);
                if (isNaN(parsedEnd.getTime())) {
                    return res.status(400).json({ success: false, message: 'Data prevista de liquidação inválida.' });
                }
                if (toDateKey(parsedEnd) !== toDateKey(credit.endDate)) {
                    changes.push({
                        field: 'endDate',
                        fieldLabel: 'Data Prevista de Liquidação',
                        oldValue: formatDatePT(credit.endDate),
                        newValue: formatDatePT(parsedEnd)
                    });
                    credit.endDate = parsedEnd;
                    financialConditionsChanged = true;
                }
            }

            // 8. Finalidade
            if (purpose !== undefined && String(purpose).trim() !== '') {
                const trimmedPurpose = String(purpose).trim();
                if (trimmedPurpose !== (credit.purpose || '').trim()) {
                    changes.push({
                        field: 'purpose',
                        fieldLabel: 'Finalidade do Crédito',
                        oldValue: credit.purpose || 'Não especificada',
                        newValue: trimmedPurpose
                    });
                    credit.purpose = trimmedPurpose;
                }
            }

            // 9. Observações
            if (notes !== undefined) {
                const trimmedNotes = String(notes).trim();
                const currentNotes = (credit.notes || '').trim();
                if (trimmedNotes !== currentNotes) {
                    changes.push({
                        field: 'notes',
                        fieldLabel: 'Observações do Processo',
                        oldValue: currentNotes || 'Sem observações',
                        newValue: trimmedNotes || 'Sem observações'
                    });
                    credit.notes = trimmedNotes;
                }
            }

            // 10. Garantias (preservando photos e documents existentes)
            if (collateral !== undefined && collateral !== '') {
                let parsedCollateral = collateral;
                if (typeof collateral === 'string') {
                    try {
                        parsedCollateral = JSON.parse(collateral);
                    } catch {
                        return res.status(400).json({ success: false, message: 'Formato inválido para as garantias.' });
                    }
                }
                if (Array.isArray(parsedCollateral)) {
                    const existingCollaterals = Array.isArray(credit.collateral) ? credit.collateral : [];
                    const updatedCollaterals = parsedCollateral.map((item, idx) => {
                        const existing = (item._id && existingCollaterals.find(c => String(c._id) === String(item._id)))
                            || existingCollaterals[idx]
                            || {};

                        const nextType = item.type || existing.type || 'other';
                        const nextDesc = (item.description !== undefined ? String(item.description) : (existing.description || '')).trim();
                        const nextVal = (item.value !== undefined && item.value !== '') ? Number(item.value) : Number(existing.value || 0);

                        const labelPrefix = `Garantia #${idx + 1}`;
                        if ((existing.type || 'other') !== nextType) {
                            changes.push({
                                field: `collateral[${idx}].type`,
                                fieldLabel: `${labelPrefix} (Tipo)`,
                                oldValue: COLLATERAL_PT[existing.type] || existing.type || 'Não definido',
                                newValue: COLLATERAL_PT[nextType] || nextType
                            });
                        }
                        if ((existing.description || '').trim() !== nextDesc) {
                            changes.push({
                                field: `collateral[${idx}].description`,
                                fieldLabel: `${labelPrefix} (Descrição)`,
                                oldValue: (existing.description || '').trim() || 'Sem descrição detalhada',
                                newValue: nextDesc || 'Sem descrição detalhada'
                            });
                        }
                        if (Number(existing.value || 0) !== nextVal) {
                            changes.push({
                                field: `collateral[${idx}].value`,
                                fieldLabel: `${labelPrefix} (Valor Estimado)`,
                                oldValue: formatCurrencyPT(existing.value || 0),
                                newValue: formatCurrencyPT(nextVal)
                            });
                        }

                        return {
                            ...(existing.toObject ? existing.toObject() : existing),
                            type: nextType,
                            customType: item.customType !== undefined ? item.customType : existing.customType,
                            description: nextDesc,
                            value: nextVal,
                            photos: existing.photos || [],
                            documents: existing.documents || []
                        };
                    });

                    credit.collateral = updatedCollaterals;
                }
            }

            if (changes.length === 0 && !req.file) {
                return res.status(400).json({
                    success: false,
                    message: 'Nenhuma alteração ou documento de evidência foi fornecido.'
                });
            }

            const isClientConfirmed = clientConfirmed === true || clientConfirmed === 'true';
            if (financialConditionsChanged && !isClientConfirmed) {
                return res.status(400).json({
                    success: false,
                    message: 'As condições financeiras foram alteradas. É obrigatório confirmar que o cliente concordou com as novas condições.'
                });
            }

            const now = new Date();
            const trimmedReason = String(reason).trim();
            credit.modifiedBy = req.user._id;
            credit.modificationReason = trimmedReason;

            if (credit.status === 'awaiting_correction') {
                const restoredStatus = credit.correctionRequest?.previousStatus === 'under_analysis' ? 'under_analysis' : 'pending';
                credit.status = restoredStatus;
                credit.currentStage = restoredStatus === 'under_analysis' ? 'analysis' : 'submission';
                if (!credit.correctionRequest) credit.correctionRequest = {};
                credit.correctionRequest.resolvedAt = now;
                credit.correctionRequest.resolvedBy = req.user._id;
            }

            credit.workflowHistory.push({
                stage: credit.currentStage,
                action: 'correction_applied',
                performedBy: req.user._id,
                timestamp: now,
                comment: trimmedReason,
                reason: trimmedReason,
                changes,
                evidenceUrl: req.file ? `/uploads/corrections/${req.file.filename}` : undefined,
                evidenceName: req.file ? req.file.originalname : undefined,
                financialConditionsChanged,
                clientConfirmed: Boolean(isClientConfirmed),
                clientConfirmationNote: clientConfirmationNote ? String(clientConfirmationNote).trim() : undefined
            });

            await credit.save();
            const populated = await populateCredit(credit._id);
            const permissions = await buildCreditPermissions(req.user, populated);
            res.json({
                success: true,
                message: 'Correcção aplicada e registada no Histórico do Processo.',
                data: { credit: populated, permissions }
            });
        } catch (error) {
            res.status(500).json({ success: false, message: 'Erro ao registar correcção', error: error.message });
        }
    }
);

// @route   PUT /api/credits/:id/recommend
// @desc    Declarar processo conforme / Recomendar aprovação ou rejeição
// @access  Private
router.put('/:id/recommend', protect, requirePermission('creditos.recommend'), auditAction('Credit', 'recommend', 'medium'), async (req, res) => {
    try {
        const { recommendation, comment } = req.body;
        const credit = await Credit.findById(req.params.id);
        if (!credit) return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        if (!ensureSameCreditInstitution(credit, req, res)) return;
        if (credit.status === 'awaiting_correction') {
            return res.status(400).json({
                success: false,
                message: 'Este processo aguarda correcção. Registe a correcção pendente antes de emitir parecer de conformidade.'
            });
        }
        if (!PRE_APPROVAL_STATUSES.includes(credit.status)) {
            return res.status(400).json({ success: false, message: 'Apenas créditos em fase pré-aprovação podem receber recomendação.' });
        }

        const decision = recommendation === 'reject' ? 'reject' : 'approve';
        const trimmedComment = comment && String(comment).trim()
            ? String(comment).trim()
            : (decision === 'reject'
                ? 'Parecer Técnico: Não Conforme — Recomendado para Rejeição.'
                : 'Parecer Técnico: Processo Conforme — Recomendado para Aprovação.');

        credit.status = 'recommended';
        credit.currentStage = 'recommendation';
        credit.workflowHistory.push({
            stage: 'recommendation',
            action: decision === 'reject' ? 'recommended_rejection' : 'recommended_approval',
            performedBy: req.user._id,
            comment: trimmedComment
        });

        await credit.save();
        const populated = await populateCredit(credit._id);
        const permissions = await buildCreditPermissions(req.user, populated);
        res.json({
            success: true,
            message: decision === 'reject'
                ? 'Parecer não conforme registado com sucesso'
                : 'Processo declarado conforme e recomendado para aprovação',
            data: { credit: populated, permissions }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao registar recomendação', error: error.message });
    }
});

// @route   PUT /api/credits/:id/reject
// @desc    Rejeitar crédito
// @access  Private (com RBAC + Fallback para Roles)
router.put('/:id/reject', protect, requirePermission('creditos.reject', ['manager', 'owner', 'super_admin', 'approver', 'admin', 'supervisor']), auditAction('Credit', 'reject', 'high'), async (req, res) => {
    try {
        const { reason } = req.body;
        const credit = await Credit.findById(req.params.id);
        if (!credit) return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        if (!ensureSameCreditInstitution(credit, req, res)) return;

        if (!PRE_APPROVAL_STATUSES.includes(credit.status)) {
            return res.status(400).json({
                success: false,
                message: 'Apenas créditos pendentes, em análise ou aguardando correcção podem ser rejeitados'
            });
        }

        credit.status = 'rejected';
        credit.currentStage = 'completed';
        credit.rejectedBy = req.user._id;
        credit.rejectedAt = new Date();
        credit.rejectionReason = reason || 'Não especificado';

        credit.workflowHistory.push({
            stage: 'approval',
            action: 'rejected',
            performedBy: req.user._id,
            comment: `Solicitação rejeitada. Motivo: ${reason || 'Não especificado'}`
        });

        await credit.save();

        await createSafeNotification({
            user: credit.client,
            institution: credit.institution,
            type: 'credit_rejected',
            title: 'Solicitação de Crédito Rejeitada',
            message: `A sua solicitação de crédito foi rejeitada. Motivo: ${credit.rejectionReason || 'Não especificado'}.`,
            metadata: { creditId: String(credit._id) }
        });

        // Enviar SMS de rejeição se disponível
        try {
            const client = await User.findById(credit.client);
            if (client && client.phone) {
                await smsService.sendCreditRejected(
                    client.phone,
                    reason,
                    req.institution,
                    req.user._id,
                    credit._id
                );
            }
        } catch (smsErr) {
            console.error('[Credits] Erro ao enviar SMS de rejeição:', smsErr.message);
        }

        const populated = await populateCredit(credit._id);
        res.json({ success: true, message: 'Crédito rejeitado com sucesso', data: { credit: populated } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao rejeitar crédito', error: error.message });
    }
});

// @route   PUT /api/credits/:id/approve
// @desc    Aprovar crédito
// @access  Private (Com Segregação de Funções e Limite por Valor)
router.put('/:id/approve', protect, requirePermission('creditos.approve'), enforceSegregationOfDuties(resolveCreditFromReq), requireApprovalLimit(resolveAmountFromReq), auditAction('Credit', 'approve', 'high'), async (req, res) => {
    try {
        const { approvedAmount } = req.body;

        const credit = await Credit.findById(req.params.id);

        if (!credit) {
            return res.status(404).json({
                success: false,
                message: 'Crédito não encontrado'
            });
        }
        if (!ensureSameCreditInstitution(credit, req, res)) return;

        // Bloquear autorização de crédito se BI ↔ Selfie forem diferentes ou não validados
        const identityCheck = await evaluateClientIdentityEligibility(credit.client);
        if (!identityCheck.eligible) {
            return res.status(403).json({
                success: false,
                code: identityCheck.code,
                message: identityCheck.reason,
                identityEligibility: identityCheck
            });
        }

        if (credit.status === 'awaiting_correction') {
            return res.status(400).json({
                success: false,
                message: 'Este processo aguarda correcção. Registe a correcção pendente antes de aprovar o crédito.'
            });
        }

        if (!['pending', 'submitted', 'under_analysis', 'under_review', 'recommended'].includes(credit.status)) {
            if (credit.status === 'approved' || credit.status === 'active') {
                const populatedExisting = await populateCredit(credit._id);
                return res.json({
                    success: true,
                    message: 'Este crédito já se encontra aprovado',
                    data: { credit: populatedExisting }
                });
            }
            return res.status(400).json({
                success: false,
                message: 'Apenas créditos pendentes podem ser aprovados'
            });
        }

        // Validar valor aprovado
        const finalApprovedAmount = approvedAmount || credit.amount;
        if (finalApprovedAmount > credit.amount) {
            return res.status(400).json({
                success: false,
                message: 'O valor aprovado não pode ser superior ao solicitado'
            });
        }

        // Validar saldo em caixa (Controlo Automático de Caixa)
        const currentBalance = await cashflowService.getCurrentBalance(credit.institution);
        if (finalApprovedAmount > currentBalance) {
            return res.status(400).json({
                success: false,
                message: 'Saldo insuficiente em caixa para conceder este empréstimo.'
            });
        }

        // Atualizar crédito
        credit.approvedAmount = finalApprovedAmount;
        credit.status = 'approved';
        credit.currentStage = 'approval';
        credit.approvedBy = req.user._id;
        credit.approvedAt = new Date();

        const overrideSuffix = req.segregationOverride === 'owner_override'
            ? ' (Aprovação directa pelo Proprietário)'
            : (req.segregationOverride === 'single_approver_override' ? ' (Aprovação em modo Operador Único)' : '');

        credit.workflowHistory.push({
            stage: 'approval',
            action: 'approved',
            performedBy: req.user._id,
            comment: `Crédito aprovado no valor de ${finalApprovedAmount.toLocaleString()} MT.${overrideSuffix}`
        });

        // O pre-save hook do Mongoose calculará monthlyPayment e totalPayable automaticamente
        await credit.save();

        // Limpar parcelas antigas caso existam (idempotência) e gerar plano de amortização via Simulation Service
        await Installment.deleteMany({ credit: credit._id });
        const simulation = simulationService.calculateSimulation(
            credit.approvedAmount,
            credit.term,
            (credit.interestRate !== undefined && credit.interestRate !== null) ? credit.interestRate : 15,
            credit.periodicity || 'monthly',
            credit.startDate || new Date(),
            credit.amortizationType || 'price'
        );

        const installments = [];
        for (let i = 0; i < simulation.schedule.length; i++) {
            const row = simulation.schedule[i];
            const dueDate = (i === 0 && credit.firstDueDate) ? credit.firstDueDate : row.dueDate;
            const installment = await Installment.create({
                credit: credit._id,
                institution: credit.institution,
                installmentNumber: row.number,
                dueDate,
                amount: row.amount,
                principal: row.principal,
                interest: row.interest,
                totalAmount: row.amount,
                status: 'pending'
            });

            installments.push(installment._id);
        }

        credit.installments = installments;
        credit.monthlyPayment = simulation.summary.paymentAmount;
        credit.totalInterest = simulation.summary.totalInterest;
        credit.totalPayable = simulation.summary.totalPayable;
        credit.remainingBalance = simulation.summary.totalPayable;
        if (!credit.firstDueDate && simulation.schedule[0]?.dueDate) {
            credit.firstDueDate = simulation.schedule[0].dueDate;
        }
        await credit.save();

        // NOTA FINANCEIRA: A saída de caixa (desembolso) é registada no acto do desembolso efectivo (/approve-disbursement)
        // para que o livro de caixa nunca registe saída antes do dinheiro sair.

        // Calcular comissão do agente automaticamente
        const client = await User.findById(credit.client);
        if (client && client.registeredBy) {
            const currentPeriod = new Date().toISOString().slice(0, 7);
            const commissionRate = 2.5; // Pode ser configurável por instituição

            await Commission.create({
                agent: client.registeredBy,
                institution: credit.institution,
                credit: credit._id,
                commissionType: 'approval',
                baseAmount: credit.approvedAmount,
                rate: commissionRate,
                amount: Commission.calculateCommission(credit.approvedAmount, commissionRate),
                status: 'pending',
                period: currentPeriod
            });
        }

        // Gerar contrato automaticamente e disponibilizar ao cliente para assinatura
        const pdfBuffer = await contractService.generateContractPDF(credit._id);
        const fileName = `contract-${credit._id}-${Date.now()}.pdf`;
        const fileUrl = await contractService.uploadToLocal(pdfBuffer, fileName);

        credit.signedContractUrl = fileUrl;
        credit.contractStatus = 'pending_signature';
        await credit.save();

        await Contract.create({
            credit: credit._id,
            institution: credit.institution,
            client: credit.client,
            contractNumber: `CONT-${credit._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`,
            fileUrl,
            status: 'pending_signature'
        });

        // Enviar SMS de aprovação
        try {
            if (client?.phone) {
                await smsService.sendCreditApproved(
                    client.phone,
                    credit.approvedAmount,
                    req.institution,
                    req.user._id,
                    credit._id
                );
            }
        } catch (smsErr) {
            console.error('[Credits] Erro ao enviar SMS de aprovação:', smsErr.message);
        }

        await createSafeNotification({
            user: credit.client,
            institution: credit.institution,
            type: 'credit_approved',
            title: 'Crédito Aprovado!',
            message: `O seu crédito de ${Number(credit.approvedAmount || 0).toLocaleString()} MT foi aprovado! Aceda à app para assinar o contrato.`,
            metadata: { creditId: String(credit._id), approvedAmount: credit.approvedAmount }
        });

        const populated = await populateCredit(credit._id);
        const permissions = await buildCreditPermissions(req.user, populated);
        res.json({
            success: true,
            message: 'Crédito aprovado e contrato gerado com sucesso',
            data: {
                credit: populated,
                permissions
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao aprovar crédito',
            error: error.message
        });
    }
});



// @route   PUT /api/credits/:id/disburse
// @desc    Solicitar desembolso do crédito (Maker Action - Passo 1/2/3 com canal e comprovativo opcional)
// @access  Private (Permission creditos.disburse / Manager / Owner / Financial)
router.put('/:id/disburse', protect, requirePermission('creditos.disburse'), handleDisbursementProofUpload, auditAction('Credit', 'disburse', 'high'), async (req, res) => {
    try {
        const { disbursementMethod, disbursementReference, disbursementNotes } = req.body || {};

        const credit = await Credit.findById(req.params.id);

        if (!credit) {
            return res.status(404).json({
                success: false,
                message: 'Crédito não encontrado'
            });
        }
        if (!ensureSameCreditInstitution(credit, req, res)) return;

        // Bloquear desembolso se BI ↔ Selfie forem diferentes ou não validados
        const identityCheck = await evaluateClientIdentityEligibility(credit.client);
        if (!identityCheck.eligible) {
            return res.status(403).json({
                success: false,
                code: identityCheck.code,
                message: identityCheck.reason,
                identityEligibility: identityCheck
            });
        }

        if (credit.status !== 'approved' || credit.contractStatus !== 'signed') {
            return res.status(400).json({
                success: false,
                message: `Crédito deve estar aprovado e contrato assinado para desembolso.`
            });
        }

        if (['awaiting_disbursement', 'disbursing'].includes(credit.currentStage)) {
            return res.status(400).json({
                success: false,
                message: 'Este crédito já possui um pedido de desembolso em curso.'
            });
        }

        const chosenMethod = disbursementMethod
            ? String(disbursementMethod).trim().toLowerCase()
            : (credit.disbursementMethod || 'mpesa');
        if (!ALLOWED_DISBURSEMENT_METHODS.includes(chosenMethod)) {
            return res.status(400).json({
                success: false,
                message: `Método de transferência inválido (${chosenMethod}).`
            });
        }

        const channelLabel = DISBURSEMENT_CHANNEL_LABELS[chosenMethod] || chosenMethod.toUpperCase();

        // MAKER ACTION: Solicitar Desembolso preservando analyzedBy original
        credit.currentStage = 'awaiting_disbursement';
        credit.disbursementMethod = chosenMethod;
        if (req.body?.disbursementAccount && String(req.body.disbursementAccount).trim()) {
            credit.disbursementAccount = String(req.body.disbursementAccount).trim();
        }

        const cleanRef = disbursementReference !== undefined ? String(disbursementReference).trim() : '';
        const cleanNotes = disbursementNotes !== undefined ? String(disbursementNotes).trim() : '';
        if (req.file || cleanRef || cleanNotes) {
            const prevProof = credit.disbursementProof?.toObject
                ? credit.disbursementProof.toObject()
                : (credit.disbursementProof || {});
            credit.disbursementProof = {
                ...prevProof,
                ...(req.file ? {
                    fileUrl: `/uploads/disbursements/${req.file.filename}`,
                    fileName: req.file.originalname,
                    mimeType: req.file.mimetype,
                    uploadedBy: req.user._id,
                    uploadedAt: new Date()
                } : {}),
                ...(cleanRef ? { reference: cleanRef } : {}),
                ...(cleanNotes ? { notes: cleanNotes } : {})
            };
        }

        credit.makerChecker = {
            ...(credit.makerChecker?.toObject ? credit.makerChecker.toObject() : (credit.makerChecker || {})),
            requestedBy: req.user._id,
            requestedAt: new Date(),
            status: 'pending'
        };

        credit.workflowHistory.push({
            stage: 'awaiting_disbursement',
            action: 'disbursement_requested',
            performedBy: req.user._id,
            comment: `Pedido de desembolso via ${channelLabel}${cleanRef ? ` (Ref: ${cleanRef})` : ''}. Aguardando autorização do Checker.`,
            ...(req.file ? {
                evidenceUrl: `/uploads/disbursements/${req.file.filename}`,
                evidenceName: req.file.originalname
            } : {})
        });

        await credit.save();
        const populated = await populateCredit(credit._id);
        const permissions = await buildCreditPermissions(req.user, populated);

        res.json({
            success: true,
            message: `Pedido de liberação de fundos registado via ${channelLabel}. Aguardando autorização para concluir.`,
            data: { credit: populated, permissions }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao solicitar desembolso',
            error: error.message
        });
    }
});

// @route   PUT /api/credits/:id/approve-disbursement
// @desc    Aprovar e executar desembolso atómico do crédito (Checker Action - Passo 1/2/3 com canal e comprovativo)
// @access  Private (Manager/Owner/Financial/Super Admin)
router.put('/:id/approve-disbursement', protect, authorize('manager', 'owner', 'super_admin', 'financial', 'admin'), handleDisbursementProofUpload, auditAction('Credit', 'approve_disbursement', 'high'), async (req, res) => {
    let lockedCredit = null;
    try {
        const { disbursementMethod, disbursementReference, disbursementNotes, useAutomatedMpesa } = req.body || {};
        const existing = await Credit.findById(req.params.id);

        if (!existing) {
            return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        }
        if (!ensureSameCreditInstitution(existing, req, res)) return;

        // Bloquear autorização de desembolso ANTES do lock se BI ↔ Selfie forem diferentes ou não validados
        const identityCheck = await evaluateClientIdentityEligibility(existing.client);
        if (!identityCheck.eligible) {
            return res.status(403).json({
                success: false,
                code: identityCheck.code,
                message: identityCheck.reason,
                identityEligibility: identityCheck
            });
        }

        if (existing.currentStage !== 'awaiting_disbursement' || existing.status !== 'approved') {
            return res.status(400).json({ success: false, message: 'Este crédito não está aprovado a aguardar liberação de fundos' });
        }

        const disbSeg = await evaluateDisbursementSegregation(req.user, existing);
        if (!disbSeg.allowed) {
            return res.status(403).json({
                success: false,
                message: disbSeg.message
            });
        }

        let resolvedMethod = existing.disbursementMethod || 'mpesa';
        if (disbursementMethod) {
            const candidate = String(disbursementMethod).trim().toLowerCase();
            if (!ALLOWED_DISBURSEMENT_METHODS.includes(candidate)) {
                return res.status(400).json({
                    success: false,
                    message: `Método de transferência inválido (${candidate}).`
                });
            }
            resolvedMethod = candidate;
        }

        // Verificar disponibilidade de caixa antes de trancar
        const currentBalance = await cashflowService.getCurrentBalance(existing.institution);
        if (existing.approvedAmount > currentBalance) {
            return res.status(400).json({
                success: false,
                message: 'Saldo insuficiente em caixa para executar este desembolso.'
            });
        }

        // Lock condicional atómico (idempotência / previne duplo desembolso concorrente)
        lockedCredit = await Credit.findOneAndUpdate(
            { _id: existing._id, institution: existing.institution, currentStage: 'awaiting_disbursement', status: 'approved' },
            { $set: { currentStage: 'disbursing' } },
            { new: true }
        );

        if (!lockedCredit) {
            return res.status(409).json({
                success: false,
                message: 'O desembolso já está a ser processado ou foi concluído por outro pedido.'
            });
        }

        lockedCredit.disbursementMethod = resolvedMethod;
        const channelLabel = DISBURSEMENT_CHANNEL_LABELS[resolvedMethod] || resolvedMethod.toUpperCase();

        const client = await User.findById(lockedCredit.client);
        const targetAccount = String(
            req.body?.disbursementAccount ||
            lockedCredit.disbursementAccount ||
            lockedCredit.bankDetails?.accountNumber ||
            client?.phone ||
            ''
        ).trim();
        if (targetAccount) {
            lockedCredit.disbursementAccount = targetAccount;
        }

        let mpesaTxId = null;

        // Invocar M-Pesa B2C quando o método for M-Pesa e o envio automático estiver ativo
        const shouldUseAutoMpesa =
            resolvedMethod === 'mpesa' &&
            (useAutomatedMpesa === true || useAutomatedMpesa === 'true');

        if (shouldUseAutoMpesa) {
            if (process.env.NODE_ENV === 'production' && !mpesaService.isConfigured()) {
                await Credit.findByIdAndUpdate(lockedCredit._id, { $set: { currentStage: 'awaiting_disbursement' } });
                return res.status(400).json({
                    success: false,
                    message: 'Credenciais M-Pesa (MPESA_API_HOST, MPESA_API_KEY, MPESA_PUBLIC_KEY, MPESA_ORIGIN, MPESA_SERVICE_PROVIDER_CODE) não configuradas no servidor.'
                });
            }

            const mpesaResult = await mpesaService.initiateB2C({
                amount: lockedCredit.approvedAmount,
                phoneNumber: targetAccount,
                referenceId: lockedCredit.loanNumber || lockedCredit._id.toString()
            });

            if (!mpesaResult.success) {
                await Credit.findByIdAndUpdate(lockedCredit._id, { $set: { currentStage: 'awaiting_disbursement' } });
                return res.status(400).json({
                    success: false,
                    message: `Falha no desembolso M-Pesa B2C: ${mpesaResult.errorMessage}`
                });
            }

            mpesaTxId = mpesaResult.transactionId;
            lockedCredit.mpesaDisbursement = {
                transactionId: mpesaResult.transactionId,
                conversationId: mpesaResult.conversationId,
                reference: mpesaResult.reference,
                phoneNumber: targetAccount,
                responseCode: mpesaResult.responseCode || 'INS-0',
                responseDescription: mpesaResult.responseDescription,
                executedAt: new Date()
            };
        }

        const cleanRef = disbursementReference !== undefined ? String(disbursementReference).trim() : '';
        const effectiveRef = cleanRef || mpesaTxId || '';
        const cleanNotes = disbursementNotes !== undefined ? String(disbursementNotes).trim() : '';
        if (req.file || effectiveRef || cleanNotes) {
            const prevProof = lockedCredit.disbursementProof?.toObject
                ? lockedCredit.disbursementProof.toObject()
                : (lockedCredit.disbursementProof || {});
            lockedCredit.disbursementProof = {
                ...prevProof,
                ...(req.file ? {
                    fileUrl: `/uploads/disbursements/${req.file.filename}`,
                    fileName: req.file.originalname,
                    mimeType: req.file.mimetype,
                    uploadedBy: req.user._id,
                    uploadedAt: new Date()
                } : {}),
                ...(effectiveRef ? { reference: effectiveRef } : {}),
                ...(cleanNotes ? { notes: cleanNotes } : {})
            };
        }

        // Concluir estado de desembolso
        lockedCredit.status = 'active';
        lockedCredit.currentStage = 'disbursement';
        lockedCredit.disbursedAt = new Date();
        lockedCredit.makerChecker.approvedBy = req.user._id;
        lockedCredit.makerChecker.approvedAt = new Date();
        lockedCredit.makerChecker.status = 'approved';
        if (!lockedCredit.remainingBalance || lockedCredit.remainingBalance <= 0) {
            lockedCredit.remainingBalance = Math.max(0, (lockedCredit.totalPayable || lockedCredit.approvedAmount) - (lockedCredit.totalPaid || 0));
        }

        const disbOverrideSuffix = disbSeg.overrideReason === 'owner_override'
            ? ' (Autorização directa pelo Proprietário)'
            : (disbSeg.overrideReason === 'single_operator_override' ? ' (Autorização em modo Operador Único)' : '');

        const proofUrl = req.file
            ? `/uploads/disbursements/${req.file.filename}`
            : lockedCredit.disbursementProof?.fileUrl;
        const proofName = req.file
            ? req.file.originalname
            : lockedCredit.disbursementProof?.fileName;
        const finalRef = cleanRef || lockedCredit.disbursementProof?.reference || '';
        const finalNotes = cleanNotes || lockedCredit.disbursementProof?.notes || '';

        lockedCredit.workflowHistory.push({
            stage: 'disbursement',
            action: 'disbursed',
            performedBy: req.user._id,
            comment: `Crédito desembolsado definitivamente via ${channelLabel}${finalRef ? ` (Ref: ${finalRef})` : ''}${finalNotes ? ` — ${finalNotes}` : ''}. Checker: ${req.user.name}${disbOverrideSuffix}`,
            ...(proofUrl ? { evidenceUrl: proofUrl, evidenceName: proofName || 'Comprovativo de Desembolso' } : {})
        });

        if (mpesaTxId) {
            lockedCredit.workflowHistory.push({
                stage: 'disbursement',
                action: 'mpesa_success',
                performedBy: req.user._id,
                comment: `Transferência M-Pesa concluída. TX ID: ${mpesaTxId}`
            });
        }

        await lockedCredit.save();

        // Registar saída efectiva no Fluxo de Caixa (apenas após confirmação do desembolso)
        const cashMethodMap = {
            mpesa: 'mpesa',
            emola: 'emola',
            mkesh: 'mkesh',
            visa: 'visa',
            bank_transfer: 'transferencia',
            cash: 'dinheiro'
        };
        await cashflowService.registerTransaction({
            institution: lockedCredit.institution,
            type: 'saida',
            category: 'emprestimo_concedido',
            amount: lockedCredit.approvedAmount,
            description: `Desembolso de empréstimo (${channelLabel}) para ${client ? client.name : 'Cliente'}`,
            reference: finalRef || lockedCredit.loanNumber || lockedCredit._id.toString(),
            paymentMethod: cashMethodMap[resolvedMethod] || 'outro',
            date: lockedCredit.disbursedAt,
            createdBy: req.user._id
        });

        // Ativar bónus pendentes de promoções associadas ao crédito
        try {
            await promotionService.activatePendingBonusesOnDisbursement(lockedCredit);
        } catch (bonusErr) {
            console.error('[Promotion] Erro ao ativar bónus no desembolso:', bonusErr.message);
        }

        if (client?.phone) {
            await smsService.sendDisbursementNotice(
                client.phone,
                lockedCredit.approvedAmount,
                resolvedMethod,
                req.institution,
                req.user._id,
                lockedCredit._id
            ).catch(() => {});
        }

        await createSafeNotification({
            user: lockedCredit.client,
            institution: lockedCredit.institution,
            type: 'credit_disbursed',
            title: 'Crédito Desembolsado!',
            message: `O valor de ${Number(lockedCredit.approvedAmount || 0).toLocaleString()} MT foi transferido via ${channelLabel}.`,
            metadata: { creditId: String(lockedCredit._id), disbursedAmount: lockedCredit.approvedAmount, channel: resolvedMethod }
        });

        const populated = await populateCredit(lockedCredit._id);
        const permissions = await buildCreditPermissions(req.user, populated);
        res.json({
            success: true,
            message: `Desembolso via ${channelLabel} autorizado e registado no histórico com sucesso.`,
            data: { credit: populated, permissions }
        });
    } catch (error) {
        if (lockedCredit && lockedCredit.currentStage === 'disbursing') {
            await Credit.findByIdAndUpdate(lockedCredit._id, { $set: { currentStage: 'awaiting_disbursement' } }).catch(() => {});
        }
        res.status(500).json({
            success: false,
            message: 'Erro ao aprovar desembolso',
            error: error.message
        });
    }
});

// @route   GET /api/credits/:id/disbursement-proof
// @desc    Visualizar ou baixar comprovativo de desembolso autenticado
// @access  Private
router.get('/:id/disbursement-proof', protect, async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.id);
        if (!credit) {
            return res.status(404).json({ success: false, message: 'Crédito não encontrado.' });
        }

        const currentInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
        const creditInstId = (credit.institution?._id || credit.institution || '').toString();
        const isSuperAdmin = req.user.role === 'super_admin';
        const isOwnClient = req.user.role === 'client' && String(credit.client) === String(req.user._id);
        const isSameInstitution = Boolean(creditInstId && currentInstId && creditInstId === currentInstId);

        if (!isSuperAdmin && !isOwnClient && !isSameInstitution) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este comprovativo.' });
        }

        const fileUrl = credit.disbursementProof?.fileUrl;
        if (!fileUrl || typeof fileUrl !== 'string') {
            return res.status(404).json({ success: false, message: 'Este crédito não possui comprovativo de desembolso anexado.' });
        }

        const uploadsRoot = path.resolve(process.cwd(), 'uploads', 'disbursements');
        const cleaned = fileUrl.replace(/^\/+/, '');
        const candidate = path.resolve(process.cwd(), cleaned);

        if (!candidate.startsWith(uploadsRoot + path.sep) || !fs.existsSync(candidate)) {
            return res.status(404).json({ success: false, message: 'Ficheiro do comprovativo não encontrado no servidor.' });
        }

        const ext = path.extname(candidate).toLowerCase();
        const mimeByExt = {
            '.pdf': 'application/pdf',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp'
        };
        const contentType = credit.disbursementProof?.mimeType || mimeByExt[ext] || 'application/octet-stream';
        const downloadName = path.basename(credit.disbursementProof?.fileName || path.basename(candidate)).replace(/["\r\n]/g, '_');

        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', `inline; filename="${downloadName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.sendFile(candidate);
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Erro ao carregar comprovativo de desembolso.',
            error: error.message
        });
    }
});

// @route   POST /api/credits/request/:id/insist
// @desc    Alert finance team that disbursement countdown has reached 0
// @access  Private (Client)
router.post('/request/:id/insist', protect, async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.id).populate('client', 'name phone');
        if (!credit) return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        
        // Notify finance team (we'll send to admin email for now)
        const financeEmail = process.env.EMAIL_USER || 'nhiquelaservicos@gmail.com';
        const subject = `[ALERTA] Desembolso Pendente - Crédito #${credit._id.toString().slice(-6)}`;
        const html = `
            <h2>Alerta de Desembolso Pendente</h2>
            <p>O cliente <strong>${credit.client?.name || 'Cliente'}</strong> está aguardando o desembolso do crédito há mais de 30 minutos.</p>
            <p><strong>Detalhes do Crédito:</strong></p>
            <ul>
                <li><strong>ID:</strong> ${credit._id}</li>
                <li><strong>Valor Solicitado:</strong> ${credit.amount} MT</li>
                <li><strong>Cliente:</strong> ${credit.client?.name} (${credit.client?.phone})</li>
                <li><strong>Data de Solicitação:</strong> ${new Date(credit.createdAt).toLocaleString()}</li>
            </ul>
            <p>Por favor, verifique a solicitação no sistema e proceda com o desembolso.</p>
        `;

        await emailService.sendEmail(financeEmail, subject, html);
        
        res.json({ success: true, message: 'Equipa de finanças alertada com sucesso' });
    } catch (error) {
        console.error('Error on insist:', error);
        res.status(500).json({ success: false, message: 'Erro ao enviar alerta' });
    }
});

// @route   POST /api/credits/:id/generate-contract
// @desc    Gerar PDF do contrato via template
// @access  Private (Owner/Manager/Admin)
router.post('/:id/generate-contract', protect, authorize('owner', 'manager', 'admin', 'super_admin', 'supervisor', 'approver'), auditAction('Credit', 'generate_contract', 'medium'), async (req, res) => {
    try {
        const { templateName } = req.body;
        const credit = await Credit.findById(req.params.id);

        if (!credit) return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        if (!ensureSameCreditInstitution(credit, req, res)) return;
        if (!['approved', 'active', 'overdue'].includes(credit.status)) {
            return res.status(400).json({ success: false, message: 'Contrato só pode ser gerado após aprovação do crédito.' });
        }

        const pdfBuffer = await contractService.generateContractPDF(credit._id, templateName);
        const fileName = `contract-${credit._id}-${Date.now()}.pdf`;
        const fileUrl = await contractService.uploadToLocal(pdfBuffer, fileName);

        credit.signedContractUrl = fileUrl; // Inicialmente apenas o template gerado
        credit.contractStatus = 'pending_signature';
        credit.currentStage = 'signature';

        credit.workflowHistory.push({
            stage: 'signature',
            action: 'contract_generated',
            performedBy: req.user._id,
            comment: `Contrato digital (${templateName || 'Padrão'}) gerado e enviado para assinatura.`
        });

        await credit.save();

        let contract = await Contract.findOne({ credit: credit._id });
        if (contract) {
            contract.fileUrl = fileUrl;
            contract.status = 'pending_signature';
            await contract.save();
        } else {
            await Contract.create({
                credit: credit._id,
                institution: credit.institution,
                client: credit.client,
                contractNumber: `CONT-${credit._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`,
                fileUrl,
                status: 'pending_signature'
            });
        }

        res.json({
            success: true,
            message: 'Contrato gerado e enviado para assinatura',
            data: { fileUrl }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/credits/:id/sign-contract
// @desc    Assinar contrato digitalmente
// @access  Private (Client)
router.post('/:id/sign-contract', protect, auditAction('Credit', 'sign_contract', 'high'), async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.id);

        if (!credit || credit.client.toString() !== req.user._id.toString()) {
            return res.status(403).json({ success: false, message: 'Acesso negado' });
        }
        if (!['approved', 'active'].includes(credit.status)) {
            return res.status(400).json({ success: false, message: 'O contrato só pode ser assinado após aprovação do crédito.' });
        }

        credit.contractStatus = 'signed';
        credit.signatureData = {
            timestamp: new Date(),
            ipAddress: req.ip,
            userAgent: req.headers['user-agent'],
            method: req.body.method || 'otp'
        };

        credit.workflowHistory.push({
            stage: 'signature',
            action: 'signed',
            performedBy: req.user._id,
            comment: 'Contrato assinado digitalmente pelo cliente.'
        });

        await credit.save();
        await Contract.updateOne(
            { credit: credit._id },
            { $set: { status: 'signed', signedAt: new Date() } }
        ).catch(() => {});

        res.json({
            success: true,
            message: 'Contrato assinado com sucesso'
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/credits/:id/upload-signed-contract
// @desc    Upload de contrato assinado manualmente pelo cliente (PDF ou Imagem) para análise/aprovação da microcrédito
// @access  Private (Client / Authorized Staff)
router.post('/:id/upload-signed-contract', protect, handleSignedContractUpload, auditAction('Credit', 'upload_signed_contract', 'high'), async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.id);
        if (!credit) {
            return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        }

        const isClientOwner = credit.client?.toString() === req.user._id.toString();
        const isStaff = ['owner', 'manager', 'admin', 'super_admin', 'supervisor', 'agent', 'representative'].includes(req.user.role);
        if (!isClientOwner && !isStaff) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este contrato' });
        }
        if (!isClientOwner && !ensureSameCreditInstitution(credit, req, res)) return;

        if (!['approved', 'active', 'overdue'].includes(credit.status)) {
            return res.status(400).json({ success: false, message: 'O contrato só pode ser enviado após aprovação do crédito.' });
        }
        if (credit.contractStatus === 'signed') {
            return res.status(400).json({ success: false, message: 'Este contrato já foi aprovado e assinado.' });
        }
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Selecione o contrato assinado em formato PDF ou Imagem antes de enviar.' });
        }

        const now = new Date();
        const fileUrl = `/uploads/contracts/signed/${req.file.filename}`;
        const fileName = req.file.originalname || req.file.filename;
        const mimeType = req.file.mimetype || 'application/pdf';

        credit.contractStatus = 'pending_review';
        credit.currentStage = 'signature';
        credit.manualContractUpload = {
            fileUrl,
            fileName,
            mimeType,
            uploadedAt: now,
            uploadedBy: req.user._id,
            reviewStatus: 'pending',
            rejectionReason: ''
        };
        credit.signatureData = {
            timestamp: now,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent'],
            method: 'manual_upload'
        };
        credit.workflowHistory.push({
            stage: 'signature',
            action: 'contract_uploaded',
            performedBy: req.user._id,
            comment: `Contrato assinado manualmente enviado (${fileName}) a aguardar aprovação da microcrédito.`,
            evidenceUrl: fileUrl,
            evidenceName: fileName
        });

        await credit.save();

        let contract = await Contract.findOne({ credit: credit._id });
        if (!contract) {
            let templateUrl = credit.signedContractUrl;
            if (!templateUrl || templateUrl.startsWith('/uploads/contracts/signed/')) {
                const pdfBuffer = await contractService.generateContractPDF(credit._id);
                const templateFileName = `contract-${credit._id}-${Date.now()}.pdf`;
                templateUrl = await contractService.uploadToLocal(pdfBuffer, templateFileName);
            }
            contract = await Contract.create({
                credit: credit._id,
                institution: credit.institution,
                client: credit.client,
                contractNumber: `CONT-${credit._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`,
                fileUrl: templateUrl,
                signedFileUrl: fileUrl,
                signedFileName: fileName,
                signedFileMimeType: mimeType,
                uploadedAt: now,
                status: 'pending_review'
            });
        } else {
            contract.signedFileUrl = fileUrl;
            contract.signedFileName = fileName;
            contract.signedFileMimeType = mimeType;
            contract.uploadedAt = now;
            contract.rejectionReason = '';
            contract.status = 'pending_review';
            await contract.save();
        }

        const staffUsers = await User.find({
            institution: credit.institution,
            role: { $in: ['owner', 'manager', 'admin', 'supervisor', 'approver'] },
            isBlocked: { $ne: true }
        }).select('_id');

        await Promise.all(
            staffUsers.map((staff) =>
                createSafeNotification({
                    user: staff._id,
                    institution: credit.institution,
                    type: 'document_update',
                    title: 'Contrato Assinado Enviado',
                    message: `O cliente enviou o contrato assinado referente ao processo #${credit.loanNumber || credit._id.toString().slice(-6).toUpperCase()} para validação e aprovação.`,
                    metadata: { creditId: String(credit._id), link: `/loans/${credit._id}` }
                })
            )
        );

        res.json({
            success: true,
            message: 'Contrato assinado enviado com sucesso! Aguarde a validação da microcrédito.',
            data: {
                contractStatus: credit.contractStatus,
                manualContractUpload: credit.manualContractUpload,
                contract
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/credits/:id/approve-contract
// @desc    Aprovar contrato assinado manualmente (Admin/Manager)
// @access  Private
router.post('/:id/approve-contract', protect, authorize('owner', 'manager', 'admin', 'super_admin', 'supervisor', 'approver'), auditAction('Credit', 'approve_contract', 'high'), async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.id);

        if (!credit) {
            return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        }
        if (!ensureSameCreditInstitution(credit, req, res)) return;

        const now = new Date();
        credit.contractStatus = 'signed';
        if (credit.manualContractUpload?.fileUrl) {
            credit.manualContractUpload.reviewStatus = 'approved';
            credit.manualContractUpload.reviewedAt = now;
            credit.manualContractUpload.reviewedBy = req.user._id;
            credit.manualContractUpload.rejectionReason = '';
            credit.signedContractUrl = credit.manualContractUpload.fileUrl;
        }

        credit.workflowHistory.push({
            stage: 'signature',
            action: 'contract_signed',
            performedBy: req.user._id,
            comment: 'Contrato assinado aprovado pela microcrédito.'
        });

        await credit.save();

        await Contract.updateOne(
            { credit: credit._id },
            {
                $set: {
                    status: 'signed',
                    signedAt: now,
                    reviewedBy: req.user._id,
                    reviewedAt: now,
                    rejectionReason: ''
                }
            }
        ).catch(() => {});

        await createSafeNotification({
            user: credit.client,
            institution: credit.institution,
            type: 'document_update',
            title: 'Contrato Aprovado!',
            message: `O contrato do seu crédito #${credit.loanNumber || credit._id.toString().slice(-6).toUpperCase()} foi aprovado pela instituição.`,
            metadata: { creditId: String(credit._id) }
        });

        res.json({
            success: true,
            message: 'Contrato aprovado com sucesso',
            data: { contractStatus: credit.contractStatus }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/credits/:id/reject-contract
// @desc    Rejeitar contrato assinado para reenvio pelo cliente (Admin/Manager)
// @access  Private
router.post('/:id/reject-contract', protect, authorize('owner', 'manager', 'admin', 'super_admin', 'supervisor', 'approver'), auditAction('Credit', 'reject-contract', 'medium'), async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.id);

        if (!credit) {
            return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        }
        if (!ensureSameCreditInstitution(credit, req, res)) return;

        const now = new Date();
        const reason = String(req.body?.reason || '').trim() || 'O contrato enviado não está conforme. Por favor baixe novamente, assine manualmente e reenvie.';

        credit.contractStatus = 'rejected';
        if (!credit.manualContractUpload) {
            credit.manualContractUpload = {};
        }
        credit.manualContractUpload.reviewStatus = 'rejected';
        credit.manualContractUpload.reviewedAt = now;
        credit.manualContractUpload.reviewedBy = req.user._id;
        credit.manualContractUpload.rejectionReason = reason;

        credit.workflowHistory.push({
            stage: 'signature',
            action: 'rejected',
            performedBy: req.user._id,
            reason,
            comment: `Contrato rejeitado pela microcrédito: ${reason}`
        });

        await credit.save();

        await Contract.updateOne(
            { credit: credit._id },
            {
                $set: {
                    status: 'rejected',
                    reviewedBy: req.user._id,
                    reviewedAt: now,
                    rejectionReason: reason
                }
            }
        ).catch(() => {});

        await createSafeNotification({
            user: credit.client,
            institution: credit.institution,
            type: 'document_update',
            title: 'Contrato Rejeitado — Reenvio Necessário',
            message: `O seu contrato do crédito #${credit.loanNumber || credit._id.toString().slice(-6).toUpperCase()} foi rejeitado: ${reason}`,
            metadata: { creditId: String(credit._id), rejectionReason: reason }
        });

        res.json({
            success: true,
            message: 'Contrato rejeitado e cliente notificado para reenvio.',
            data: { contractStatus: credit.contractStatus, reason }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   PUT /api/credits/:id/installments/:installmentId/toggle-status
// @desc    Desactivado por conformidade financeira — pagamentos devem ser registados via /api/payments
// @access  Private (Admin/Manager)
router.put('/:id/installments/:installmentId/toggle-status', protect, authorize('owner', 'manager', 'agent', 'admin', 'super_admin'), async (req, res) => {
    return res.status(403).json({
        success: false,
        message: 'A alteração directa do estado da parcela foi desactivada. Registe e confirme o pagamento pelo módulo Cobranças (/api/payments) para manter o livro de caixa conciliado.'
    });
});

// @route   PUT /api/credits/:id/restructure
// @desc    Reestruturação de um crédito (alteração de prazos/valores)
// @access  Private (Manager/Owner)
router.put('/:id/restructure', protect, authorize('manager', 'owner', 'super_admin'), auditAction('Credit', 'restructure', 'high'), async (req, res) => {
    try {
        const { newTerm, newAmount, reason } = req.body;
        const credit = await Credit.findById(req.params.id);

        if (!credit) return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        if (!ensureSameCreditInstitution(credit, req, res)) return;
        if (!['active', 'overdue', 'restructured'].includes(credit.status)) {
            return res.status(400).json({ success: false, message: 'Apenas créditos activos ou em atraso podem ser reestruturados.' });
        }

        // Backup do estado anterior na auditoria
        credit.workflowHistory.push({
            stage: 'analysis',
            action: 'restructured',
            performedBy: req.user._id,
            timestamp: new Date(),
            comment: `Reestruturação: ${reason || 'Sem motivo especificado'}. Termo anterior: ${credit.term}, Valor: ${credit.amount}`
        });

        if (newTerm) credit.term = newTerm;
        if (newAmount) credit.approvedAmount = newAmount;

        credit.status = 'restructured';
        await credit.save();

        res.json({
            success: true,
            data: { credit }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao reestruturar crédito', error: error.message });
    }
});

// @route   PUT /api/credits/:id/liquidate
// @desc    Liquidação antecipada de um crédito com perdão de juros futuros
// @access  Private (Manager/Owner)
router.put('/:id/liquidate', protect, authorize('manager', 'owner', 'super_admin'), auditAction('Credit', 'liquidate', 'high'), async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.id);
        if (!credit) {
            return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        }
        if (!ensureSameCreditInstitution(credit, req, res)) return;

        if (credit.status !== 'active' && credit.status !== 'overdue') {
            return res.status(400).json({ success: false, message: 'Apenas créditos ativos ou em atraso podem ser liquidados' });
        }

        // Buscar todas as parcelas não pagas
        const installments = await Installment.find({ credit: credit._id, status: { $ne: 'paid' } });

        let amountToPayCapital = 0;
        let amountToPayInterest = 0;
        let amountToPayLateFee = 0;
        let forgivenInterest = 0;

        const now = new Date();
        const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

        for (const inst of installments) {
            const totalPrincipal = Number(inst.principal || 0);
            const totalInterest = Number(inst.interest || 0);
            const totalLateFee = Number(inst.lateFee || 0);
            const alreadyPaid = Number(inst.paidAmount || 0);

            let remPaid = alreadyPaid;
            const paidLate = Math.min(totalLateFee, remPaid); remPaid = Math.max(0, remPaid - paidLate);
            const paidInt = Math.min(totalInterest, remPaid); remPaid = Math.max(0, remPaid - paidInt);
            const paidCap = Math.min(totalPrincipal, remPaid);

            const unpaidLate = Math.max(0, totalLateFee - paidLate);
            const unpaidInterest = Math.max(0, totalInterest - paidInt);
            const unpaidPrincipal = Math.max(0, totalPrincipal - paidCap);

            amountToPayCapital = round2(amountToPayCapital + unpaidPrincipal);
            amountToPayLateFee = round2(amountToPayLateFee + unpaidLate);

            if (new Date(inst.dueDate) < now) {
                amountToPayInterest = round2(amountToPayInterest + unpaidInterest);
                inst.paidAmount = round2(totalPrincipal + totalInterest + totalLateFee);
            } else {
                forgivenInterest = round2(forgivenInterest + unpaidInterest);
                inst.interest = paidInt;
                inst.totalAmount = round2(totalPrincipal + inst.interest + totalLateFee);
                inst.paidAmount = inst.totalAmount;
            }

            inst.status = 'paid';
            inst.paidAt = now;
            await inst.save();
        }

        const totalToPay = round2(amountToPayCapital + amountToPayInterest + amountToPayLateFee);

        credit.totalPaid = round2((credit.totalPaid || 0) + totalToPay);
        credit.remainingBalance = 0;
        credit.status = 'paid';
        credit.lastPaymentDate = now;

        credit.workflowHistory.push({
            stage: 'disbursement',
            action: 'liquidated_early',
            performedBy: req.user._id,
            timestamp: now,
            comment: `Liquidação antecipada efetuada. Capital pago: ${amountToPayCapital} MT, Juros vencidos: ${amountToPayInterest} MT, Multas: ${amountToPayLateFee} MT. Juros perdoados: ${forgivenInterest} MT.`
        });

        const creditClient = await User.findById(credit.client);
        const clientName = creditClient ? creditClient.name : 'Cliente';

        if (amountToPayCapital > 0) {
            await cashflowService.registerTransaction({
                institution: credit.institution,
                type: 'entrada',
                category: 'reembolso_emprestimo',
                amount: amountToPayCapital,
                description: `Liquidação antecipada (Capital) - ${clientName}`,
                reference: credit.loanNumber || credit._id.toString(),
                paymentMethod: 'dinheiro',
                createdBy: req.user._id,
                date: now
            });
        }

        if (amountToPayInterest > 0) {
            await cashflowService.registerTransaction({
                institution: credit.institution,
                type: 'entrada',
                category: 'juros',
                amount: amountToPayInterest,
                description: `Liquidação antecipada (Juros Vencidos) - ${clientName}`,
                reference: credit.loanNumber || credit._id.toString(),
                paymentMethod: 'dinheiro',
                createdBy: req.user._id,
                date: now
            });
        }

        if (amountToPayLateFee > 0) {
            await cashflowService.registerTransaction({
                institution: credit.institution,
                type: 'entrada',
                category: 'multa',
                amount: amountToPayLateFee,
                description: `Liquidação antecipada (Multas de Mora) - ${clientName}`,
                reference: credit.loanNumber || credit._id.toString(),
                paymentMethod: 'dinheiro',
                createdBy: req.user._id,
                date: now
            });
        }

        await credit.save();

        res.json({
            success: true,
            data: { credit }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao liquidar crédito', error: error.message });
    }
});
// @route   POST /api/credits/:id/collateral/:collateralId/photos
// @desc    Upload de foto para uma garantia específica
// @access  Private
router.post('/:id/collateral/:collateralId/photos', protect, authorize('admin', 'manager', 'owner', 'supervisor', 'agent', 'representative'), uploadCollateral.single('photo'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Nenhuma imagem enviada.' });
        }

        const credit = await Credit.findOne({ _id: req.params.id, institution: req.institution });
        if (!credit) {
            return res.status(404).json({ success: false, message: 'Crédito não encontrado.' });
        }

        const collateralItem = credit.collateral.id(req.params.collateralId);
        if (!collateralItem) {
            return res.status(404).json({ success: false, message: 'Garantia não encontrada.' });
        }

        // Adiciona a foto no array
        const photoUrl = `/uploads/collateral/${req.file.filename}`;
        collateralItem.photos.push(photoUrl);

        await credit.save();

        res.json({
            success: true,
            message: 'Foto carregada com sucesso.',
            data: collateralItem
        });
    } catch (error) {
        console.error('Upload Collateral Photo Error:', error);
        res.status(500).json({ success: false, message: 'Erro ao carregar a foto.', error: error.message });
    }
});

// @route   POST /api/credits/upload-collateral-photo
// @desc    Upload de foto de garantia antes da criação do pedido
// @access  Private (Qualquer utilizador autenticado)
router.post('/upload-collateral-photo', protect, uploadCollateral.single('photo'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Nenhuma imagem enviada.' });
        }

        const photoUrl = `/uploads/collateral/${req.file.filename}`;

        res.json({
            success: true,
            message: 'Foto de garantia enviada com sucesso.',
            photoUrl
        });
    } catch (error) {
        console.error('Upload Temp Collateral Photo Error:', error);
        res.status(500).json({ success: false, message: 'Erro ao carregar a foto.', error: error.message });
    }
});

// @route   DELETE /api/credits/:id
// @desc    Remover empréstimo (apenas rascunhos/pendentes/rejeitados/em correcção/cancelados sem pagamentos confirmados)
// @access  Private (Owner/Manager/Admin/SuperAdmin)
router.delete(
    '/:id',
    protect,
    authorize('owner', 'manager', 'admin', 'super_admin'),
    auditAction('Credit', 'delete', 'high'),
    async (req, res) => {
        try {
            const credit = await Credit.findById(req.params.id);
            if (!credit) {
                return res.status(404).json({
                    success: false,
                    message: 'Empréstimo não encontrado.'
                });
            }

            const currentInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
            const creditInstId = (credit.institution?._id || credit.institution || '').toString();
            const isSameInstitution = req.user.role === 'super_admin' || (creditInstId && currentInstId && creditInstId === currentInstId);

            if (!isSameInstitution) {
                return res.status(403).json({
                    success: false,
                    message: 'Acesso negado.'
                });
            }

            const deletableStatuses = [
                'draft',
                'pending',
                'submitted',
                'under_analysis',
                'under_review',
                'waiting_documents',
                'awaiting_correction',
                'recommended',
                'rejected',
                'cancelled'
            ];

            const confirmedPaymentsCount = await Payment.countDocuments({
                credit: credit._id,
                status: { $in: ['confirmed', 'completed'] }
            });

            if (!deletableStatuses.includes(credit.status) || Number(credit.totalPaid || 0) > 0 || confirmedPaymentsCount > 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Não é possível remover um empréstimo já aprovado, desembolsado ou com pagamentos registados.'
                });
            }

            await Promise.all([
                Installment.deleteMany({ credit: credit._id }),
                Contract.deleteMany({ credit: credit._id }),
                Commission.deleteMany({ credit: credit._id }),
                Payment.deleteMany({ credit: credit._id, status: { $nin: ['confirmed', 'completed'] } })
            ]);

            await Credit.findByIdAndDelete(credit._id);

            res.json({
                success: true,
                message: 'Empréstimo removido com sucesso.'
            });
        } catch (error) {
            console.error('Delete Credit Error:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao remover empréstimo.',
                error: error.message
            });
        }
    }
);

export default router;
