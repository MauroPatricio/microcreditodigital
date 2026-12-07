import express from 'express';
import Institution from '../models/Institution.js';
import SubscriptionRequest from '../models/SubscriptionRequest.js';
import SubscriptionPackage, { seedDefaultPackages } from '../models/SubscriptionPackage.js';
import Credit from '../models/Credit.js';
import User from '../models/User.js';
import Installment from '../models/Installment.js';
import Notification from '../models/Notification.js';
import { getOrInitPlatformConfig } from '../models/PlatformConfig.js';
import { calculateConfidence } from '../services/confidenceService.js';
import { protect, authorize } from '../middleware/auth.js';
import { auditAction } from '../middleware/auditMiddleware.js';
import uploadPaymentReceipt from '../middleware/uploadPaymentMiddleware.js';
import {
  handleSubmitSubscriptionRequest,
  handleApproveSubscriptionRequest,
  handleRejectSubscriptionRequest,
} from './subscriptions.js';
import { ALL_FEATURE_CODES, DEFAULT_FEATURES_BY_LEGACY_PLAN } from '../config/packageFeatures.js';
import emailService, { normalizeEmailList } from '../services/emailService.js';
import multer from 'multer';
import path from 'path';

const router = express.Router();

// Configurar multer para upload de logo
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, process.env.UPLOAD_PATH || './uploads/documents');
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'logo-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 2097152 // 2MB
    },
    fileFilter: function (req, file, cb) {
        const allowedTypes = /jpeg|jpg|png/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);

        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Apenas imagens JPEG e PNG são permitidas'));
        }
    }
});

// @route   POST /api/institutions
// @desc    Criar uma nova instituição (Apenas por super_admin ou via fluxo de registro de owner)
// @access  Private/SuperAdmin
// @route   POST /api/institutions
// @desc    Criar uma nova instituição (Agente SuperAdmin ou Owner)
// @access  Private
router.post('/', protect, authorize('super_admin', 'owner'), auditAction('Institution', 'create', 'high'), async (req, res) => {
    try {
        const { name, email, phone, nuit, address } = req.body;

        const trialExpiresAt = new Date();
        trialExpiresAt.setDate(trialExpiresAt.getDate() + 7);

        const institution = await Institution.create({
            name,
            email,
            phone,
            nuit,
            address,
            owner: req.user._id,
            subscription: {
                plan: 'trial',
                packageName: 'Período Experimental (7 Dias)',
                status: 'active',
                expiresAt: trialExpiresAt
            }
        });

        // Criar template de contrato padrão para a nova instituição
        try {
            const ContractTemplate = (await import('../models/ContractTemplate.js')).default;
            await ContractTemplate.create({
                institution: institution._id,
                name: 'loan_contract_standard',
                title: 'Contrato de Empréstimo de Microcrédito',
                content: `
                    <h1>CONTRATO DE EMPRÉSTIMO</h1>
                    <p>Pelo presente instrumento particular, a <strong>{{institution_name}}</strong>...</p>
                    <p>O cliente <strong>{{client_name}}</strong>, portador do BI {{client_bi}}...</p>
                    <p>Montante: {{loan_amount}} {{currency}}</p>
                    <p>Data: {{current_date}}</p>
                `,
                placeholders: [
                    { key: 'institution_name', description: 'Nome da firma' },
                    { key: 'client_name', description: 'Nome do cliente' },
                    { key: 'loan_amount', description: 'Valor solicitado' }
                ]
            });
        } catch (templateError) {
            console.error('Erro ao criar template padrão:', templateError);
            // Non-blocking error, we still created the institution
        }

        // Se for o primeiro, definir como ativo
        if (!req.user.activeInstitution) {
            req.user.activeInstitution = institution._id;
            await req.user.save();
        }

        // Notificar Super Admins sobre nova instituição cadastrada
        (async () => {
            try {
                const [platformConfig, superAdmins] = await Promise.all([
                    getOrInitPlatformConfig().catch(() => null),
                    User.find({ role: 'super_admin', isBlocked: { $ne: true } }).select('_id email paymentNotificationEmail receivePaymentEmails'),
                ]);
                if (Array.isArray(superAdmins) && superAdmins.length > 0) {
                    await Promise.all(
                        superAdmins.map((sa) =>
                            Notification.create({
                                user: sa._id,
                                institution: institution._id,
                                type: 'general',
                                title: 'Nova Instituição Cadastrada',
                                message: `A instituição ${institution.name} foi cadastrada no sistema.`,
                                metadata: { institutionId: institution._id, link: '/superadmin-subscriptions' },
                            }).catch(() => {})
                        )
                    );
                }
                const saEmails = (superAdmins || [])
                    .filter((sa) => sa.receivePaymentEmails !== false)
                    .map((sa) => sa.paymentNotificationEmail || sa.email)
                    .filter(Boolean);
                await emailService.sendNewInstitutionAlert({
                    institution,
                    owner: req.user,
                    platformConfig,
                    extraRecipients: saEmails,
                });
            } catch (alertErr) {
                console.error('[Institutions] Falha ao enviar alerta de nova instituição:', alertErr.message);
            }
        })();

        res.status(201).json({
            success: true,
            data: institution
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao criar instituição',
            error: error.message
        });
    }
});

// @route   GET /api/institutions/public
// @desc    Listar instituições públicas para registo na app mobile (Apenas pacotes premium)
// @access  Public
router.get('/public', async (req, res) => {
    try {
        const institutions = await Institution.find({
            isActive: true,
            'subscription.plan': 'premium',
            'subscription.status': 'active'
        }).select('_id name settings.appearance.logoUrl');

        res.json({
            success: true,
            data: institutions
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar instituições públicas',
            error: error.message
        });
    }
});

// @route   GET /api/institutions/all
// @desc    Listar todas as instituições do Owner
// @access  Private (Owner)
router.get('/all', protect, authorize('owner', 'super_admin'), async (req, res) => {
    try {
        const query = req.user.role === 'super_admin' ? {} : { owner: req.user._id };
        const institutions = await Institution.find(query);

        res.json({
            success: true,
            data: institutions
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar instituições',
            error: error.message
        });
    }
});

// @route   POST /api/institutions/switch/:id
// @desc    Alternar instituição ativa
// @access  Private (Owner)
router.post('/switch/:id', protect, authorize('owner', 'super_admin'), auditAction('User', 'switch_tenant', 'low'), async (req, res) => {
    try {
        const institution = await Institution.findOne({
            _id: req.params.id,
            ...(req.user.role !== 'super_admin' && { owner: req.user._id })
        });

        if (!institution) {
            return res.status(404).json({
                success: false,
                message: 'Instituição não encontrada ou acesso negado'
            });
        }

        req.user.activeInstitution = institution._id;
        await req.user.save();

        res.json({
            success: true,
            message: `Contexto alterado para: ${institution.name}`,
            data: institution
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao alternar instituição',
            error: error.message
        });
    }
});

// @route   GET /api/institutions/my
// @desc    Obter detalhes da minha instituição
// @access  Private (Owner, Manager, Agent)
router.get('/my', protect, async (req, res) => {
    try {
        if (!req.user.institution) {
            return res.status(404).json({
                success: false,
                message: 'Instituição não encontrada para este usuário'
            });
        }

        const institution = await Institution.findById(req.user.institution._id)
            .populate('owner', 'name email');

        const obj = institution ? institution.toObject() : null;
        if (obj?.settings?.notificationSettings?.emailConfig) {
            obj.settings.notificationSettings.emailConfig.hasSmtpPassword = Boolean(
                obj.settings.notificationSettings.emailConfig.smtpPassword
            );
            obj.settings.notificationSettings.emailConfig.smtpPassword = '';
        }

        res.json({
            success: true,
            data: obj
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao buscar instituição',
            error: error.message
        });
    }
});

// @route   PUT /api/institutions/my
// @desc    Atualizar minha instituição (allowlist estrita: nunca altera subscription/owner/isActive)
// @access  Private (Owner/Admin)
router.put('/my', protect, authorize('owner', 'admin'), auditAction('Institution', 'update', 'medium'), async (req, res) => {
    try {
        const instId = req.institutionId || req.user.institution?._id || req.user.institution;
        const current = await Institution.findById(instId);
        if (!current) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada' });
        }

        const ALLOWED_INSTITUTION_FIELDS = ['name', 'email', 'phone', 'address', 'nuit', 'settings'];
        const payload = {};
        for (const key of ALLOWED_INSTITUTION_FIELDS) {
            if (req.body[key] !== undefined) {
                payload[key] = req.body[key];
            }
        }

        // Não permitir valores negativos nas taxas de juro, gestão e multas
        if (payload.settings?.interestRates) {
            const rates = payload.settings.interestRates;
            if (rates.default !== undefined) rates.default = Math.max(0, Number(rates.default) || 0);
            if (rates.management !== undefined) rates.management = Math.max(0, Number(rates.management) || 0);
            if (rates.late !== undefined) rates.late = Math.max(0, Number(rates.late) || 0);
        }

        if (payload.settings?.notificationSettings?.emailConfig) {
            const prevCfg = current.settings?.notificationSettings?.emailConfig?.toObject?.()
                || current.settings?.notificationSettings?.emailConfig
                || {};
            const incCfg = payload.settings.notificationSettings.emailConfig;
            payload.settings.notificationSettings.emailConfig = {
                ...prevCfg,
                ...incCfg,
                smtpPassword: (incCfg.smtpPassword && String(incCfg.smtpPassword).trim() !== '')
                    ? incCfg.smtpPassword
                    : (prevCfg.smtpPassword || ''),
                alertRecipients: incCfg.alertRecipients !== undefined
                    ? normalizeEmailList(incCfg.alertRecipients)
                    : (prevCfg.alertRecipients || []),
            };
        }

        const institution = await Institution.findByIdAndUpdate(
            instId,
            payload,
            { new: true, runValidators: true }
        );

        const obj = institution ? institution.toObject() : null;
        if (obj?.settings?.notificationSettings?.emailConfig) {
            obj.settings.notificationSettings.emailConfig.hasSmtpPassword = Boolean(
                obj.settings.notificationSettings.emailConfig.smtpPassword
            );
            obj.settings.notificationSettings.emailConfig.smtpPassword = '';
        }

        res.json({
            success: true,
            data: obj
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao atualizar instituição',
            error: error.message
        });
    }
});

// Helper anti-SSRF para validar smtpHost antes de testar ligação externa
const isPrivateOrLocalHost = (host) => {
    if (!host || typeof host !== 'string') return false;
    const h = host.trim().toLowerCase();
    if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) return true;
    if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
    return false;
};

// @route   POST /api/institutions/my/test-email
// @desc    Testar configuração de email da instituição (recepção e envio)
// @access  Private (Owner/Admin)
router.post('/my/test-email', protect, authorize('owner', 'admin'), async (req, res) => {
    try {
        const instId = req.institutionId || req.user.institution?._id || req.user.institution;
        const current = await Institution.findById(instId);
        if (!current) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada' });
        }

        const { to, emailConfig } = req.body || {};
        if (emailConfig?.smtpHost && isPrivateOrLocalHost(emailConfig.smtpHost)) {
            return res.status(400).json({
                success: false,
                message: 'Host SMTP inválido ou reservado à rede interna.'
            });
        }
        const prevCfg = current.settings?.notificationSettings?.emailConfig?.toObject?.()
            || current.settings?.notificationSettings?.emailConfig
            || {};
        const mergedCfg = emailConfig
            ? {
                ...prevCfg,
                ...emailConfig,
                smtpPassword: (emailConfig.smtpPassword && String(emailConfig.smtpPassword).trim() !== '')
                    ? emailConfig.smtpPassword
                    : prevCfg.smtpPassword,
            }
            : prevCfg;

        const recipients = normalizeEmailList(
            to || mergedCfg.alertRecipients || current.email || req.user.email
        );
        if (recipients.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Informe pelo menos um email válido para testar a recepção.',
            });
        }

        const result = await emailService.sendEmail(
            recipients,
            `Teste de Alertas — ${current.name}`,
            `<h2>Configuração de Email Verificada</h2><p>A instituição <strong>${current.name}</strong> receberá notificações e alertas de pagamentos neste endereço.</p>`,
            {
                institutionId: instId,
                overrideConfig: (mergedCfg.smtpUser && mergedCfg.smtpPassword) ? mergedCfg : null,
            }
        );

        if (!result.success) {
            return res.status(400).json({
                success: false,
                message: `Falha ao enviar email de teste: ${result.error}`,
            });
        }

        res.json({
            success: true,
            message: `Email de teste enviado para: ${recipients.join(', ')}`,
            data: result,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/institutions/simulator-config
// @desc    Obter configurações do simulador de crédito da instituição
// @access  Private (Owner, Admin, Manager, Supervisor)
router.get('/simulator-config', protect, async (req, res) => {
    try {
        const instId = req.institutionId || req.user.institution?._id || req.user.institution;
        const institution = await Institution.findById(instId);
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada' });
        }

        const config = institution.settings?.creditSimulator || {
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
            taxRate: 0,
            lateFeeDailyRate: 1,
            lateFeeFixed: 50,
            gracePeriodDays: 0,
            progressiveLimit: {
                minPaidCreditsForLevel2: 3,
                minDaysObservationLevel2: 60,
                level2IncreasePercentage: 15,
                minPaidCreditsForLevel3: 6,
                level3IncreasePercentage: 25,
                maxDebtToIncomeRatio: 40,
                autoApproveIncrease: false
            }
        };

        res.json({
            success: true,
            data: config
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   PUT /api/institutions/simulator-config
// @desc    Atualizar configurações do simulador de crédito
// @access  Private (Owner, Admin, Manager)
router.put('/simulator-config', protect, authorize('owner', 'admin', 'manager', 'super_admin'), auditAction('Institution', 'update_simulator_config', 'high'), async (req, res) => {
    try {
        const instId = req.institutionId || req.user.institution?._id || req.user.institution;
        const institution = await Institution.findById(instId);
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada' });
        }

        const incoming = req.body;

        // Validar e garantir que os prazos são exatamente 15, 21 e 30 dias
        let terms = incoming.terms;
        if (!Array.isArray(terms) || terms.length === 0) {
            terms = [
                { days: 15, label: '15 Dias', active: true, interestRate: 10, feeRate: 0, fixedFee: 0 },
                { days: 21, label: '21 Dias', active: true, interestRate: 15, feeRate: 0, fixedFee: 0 },
                { days: 30, label: '30 Dias', active: true, interestRate: 20, feeRate: 0, fixedFee: 0 }
            ];
        } else {
            // Assegurar que os 3 prazos existem
            const validDays = [15, 21, 30];
            terms = validDays.map(d => {
                const found = terms.find(t => Number(t.days) === d);
                if (found) {
                    return {
                        days: d,
                        label: found.label || `${d} Dias`,
                        active: Boolean(found.active),
                        interestRate: Math.max(0, parseFloat(found.interestRate) || 0),
                        feeRate: Math.max(0, parseFloat(found.feeRate) || 0),
                        fixedFee: Math.max(0, parseFloat(found.fixedFee) || 0),
                        description: found.description || `Microcrédito de ${d} dias`
                    };
                }
                return {
                    days: d,
                    label: `${d} Dias`,
                    active: true,
                    interestRate: d === 15 ? 10 : (d === 21 ? 15 : 20),
                    feeRate: 0,
                    fixedFee: 0,
                    description: `Microcrédito de ${d} dias`
                };
            });
        }

        // Pelo menos 1 prazo deve estar ativo
        if (!terms.some(t => t.active)) {
            return res.status(400).json({
                success: false,
                message: 'Pelo menos um prazo de crédito (15, 21 ou 30 dias) deve estar ativo.'
            });
        }

        const minAmount = Math.max(100, parseFloat(incoming.minAmount) || 500);
        const initialAmount = Math.max(minAmount, parseFloat(incoming.initialAmount) || 2000);
        const maxAmount = Math.max(initialAmount, parseFloat(incoming.maxAmount) || 50000);
        const newClientLimit = Math.max(minAmount, parseFloat(incoming.newClientLimit) || initialAmount);
        const recurringClientMaxLimit = Math.min(maxAmount, Math.max(newClientLimit, parseFloat(incoming.recurringClientMaxLimit) || 20000));
        const stepAmount = Math.max(10, parseFloat(incoming.stepAmount) || 100);

        const creditSimulator = {
            minAmount,
            initialAmount,
            maxAmount,
            stepAmount,
            newClientLimit,
            recurringClientMaxLimit,
            terms,
            calculationMethod: incoming.calculationMethod === 'declining_balance' ? 'declining_balance' : 'flat',
            taxRate: Math.max(0, parseFloat(incoming.taxRate) || 0),
            lateFeeDailyRate: Math.max(0, parseFloat(incoming.lateFeeDailyRate) || 1),
            lateFeeFixed: Math.max(0, parseFloat(incoming.lateFeeFixed) || 50),
            gracePeriodDays: Math.max(0, parseInt(incoming.gracePeriodDays) || 0),
            progressiveLimit: {
                minPaidCreditsForLevel2: Math.max(1, parseInt(incoming.progressiveLimit?.minPaidCreditsForLevel2) || 3),
                minDaysObservationLevel2: Math.max(1, parseInt(incoming.progressiveLimit?.minDaysObservationLevel2) || 60),
                level2IncreasePercentage: Math.max(1, parseFloat(incoming.progressiveLimit?.level2IncreasePercentage) || 15),
                minPaidCreditsForLevel3: Math.max(2, parseInt(incoming.progressiveLimit?.minPaidCreditsForLevel3) || 6),
                level3IncreasePercentage: Math.max(1, parseFloat(incoming.progressiveLimit?.level3IncreasePercentage) || 25),
                maxDebtToIncomeRatio: Math.max(10, parseFloat(incoming.progressiveLimit?.maxDebtToIncomeRatio) || 40),
                autoApproveIncrease: Boolean(incoming.progressiveLimit?.autoApproveIncrease)
            }
        };

        if (!institution.settings) institution.settings = {};
        institution.settings.creditSimulator = creditSimulator;

        // Sincronizar loanLimits gerais
        institution.settings.loanLimits = {
            min: minAmount,
            max: maxAmount
        };

        await institution.save();

        res.json({
            success: true,
            message: 'Configurações do simulador de crédito salvas com sucesso!',
            data: creditSimulator
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/institutions/stats/global
// @desc    Métricas consolidadas de todas as instituições do Owner
// @access  Private (Owner)
router.get('/stats/global', protect, authorize('owner', 'super_admin'), async (req, res) => {
    try {
        const query = req.user.role === 'super_admin' ? {} : { owner: req.user._id };
        const institutions = await Institution.find(query);
        const instIds = institutions.map(i => i._id);

        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        const [volumeData, clients, credits, installments] = await Promise.all([
            Credit.aggregate([
                { $match: { institution: { $in: instIds } } },
                { $group: { _id: '$institution', totalValue: { $sum: '$amount' } } }
            ]),
            User.find({ role: 'client', institution: { $in: instIds } })
                .select('_id institution riskProfile creditLimit createdAt')
                .lean(),
            Credit.find({ institution: { $in: instIds } })
                .select('_id client institution amount approvedAmount totalPayable totalPaid status overdueDays timesLate delayPenalties createdAt')
                .lean(),
            Installment.find({ institution: { $in: instIds } })
                .select('credit client institution status dueDate paidAt totalAmount paidAmount lateFee')
                .lean()
        ]);

        const volumeMap = {};
        volumeData.forEach(v => {
            volumeMap[v._id.toString()] = v.totalValue;
        });

        // Mapear crédito -> cliente (pois Installment referencia credit, não client)
        const creditClientMap = {};
        const creditsByClient = {};
        credits.forEach(c => {
            const cid = c.client?.toString();
            if (!cid) return;
            creditClientMap[c._id.toString()] = cid;
            if (!creditsByClient[cid]) creditsByClient[cid] = [];
            creditsByClient[cid].push(c);
        });

        const installmentsByClient = {};
        installments.forEach(inst => {
            const cid = inst.client?.toString() || creditClientMap[inst.credit?.toString()];
            if (!cid) return;
            if (!installmentsByClient[cid]) installmentsByClient[cid] = [];
            installmentsByClient[cid].push(inst);
        });

        const levelMeta = {
            5: { level: 5, label: 'Nível 5 — Muito Confiável', color: '#16A34A', count: 0, totalPaidVolume: 0 },
            4: { level: 4, label: 'Nível 4 — Confiável', color: '#2563EB', count: 0, totalPaidVolume: 0 },
            3: { level: 3, label: 'Nível 3 — Moderado', color: '#EAB308', count: 0, totalPaidVolume: 0 },
            2: { level: 2, label: 'Nível 2 — Arriscado', color: '#F97316', count: 0, totalPaidVolume: 0 },
            1: { level: 1, label: 'Nível 1 — Muito Arriscado', color: '#DC2626', count: 0, totalPaidVolume: 0 }
        };

        for (const client of clients) {
            const cid = client._id.toString();
            const result = await calculateConfidence(
                client,
                creditsByClient[cid] || [],
                installmentsByClient[cid] || []
            );
            const bucket = levelMeta[result.confidenceLevel] || levelMeta[3];
            bucket.count++;
            bucket.totalPaidVolume += result.metrics?.totalPaidVolume || 0;
        }

        const totalClients = clients.length;
        const portfolioDistribution = [5, 4, 3, 2, 1].map(lvl => {
            const bucket = levelMeta[lvl];
            return {
                level: bucket.level,
                label: bucket.label,
                color: bucket.color,
                count: bucket.count,
                percentage: totalClients > 0 ? Math.round((bucket.count / totalClients) * 1000) / 10 : 0,
                totalPaidVolume: Math.round(bucket.totalPaidVolume * 100) / 100
            };
        });

        // Métricas reais de pagamento da carteira
        const excludedStatuses = ['rejected', 'cancelled', 'draft'];
        const effectiveCredits = credits.filter(c => !excludedStatuses.includes(c.status));
        const totalExpectedAmount = effectiveCredits.reduce(
            (sum, c) => sum + (c.totalPayable || c.approvedAmount || c.amount || 0),
            0
        );
        const totalPaidAmount = effectiveCredits.reduce(
            (sum, c) => sum + (c.totalPaid || 0),
            0
        );
        const collectionRate = totalExpectedAmount > 0
            ? Math.round((totalPaidAmount / totalExpectedAmount) * 1000) / 10
            : 0;

        const paidCreditsCount = credits.filter(c => c.status === 'paid').length;
        const overdueCreditsCount = credits.filter(c => c.status === 'overdue' || c.status === 'defaulted').length;

        const now = new Date();
        let paidOnTimeInstallments = 0;
        let evaluatedInstallments = 0;
        let overdueInstallmentsCount = 0;

        installments.forEach(inst => {
            const dueDate = inst.dueDate ? new Date(inst.dueDate) : null;
            const paidAt = inst.paidAt ? new Date(inst.paidAt) : null;
            if (inst.status === 'paid' || paidAt) {
                evaluatedInstallments++;
                if (!paidAt || !dueDate || paidAt <= dueDate) {
                    paidOnTimeInstallments++;
                }
            } else if (inst.status === 'overdue' || (dueDate && dueDate < now)) {
                evaluatedInstallments++;
                overdueInstallmentsCount++;
            }
        });

        const onTimePaymentRate = evaluatedInstallments > 0
            ? Math.round((paidOnTimeInstallments / evaluatedInstallments) * 1000) / 10
            : null;

        const newInstitutionsThisMonth = institutions.filter(
            i => i.createdAt && new Date(i.createdAt) >= startOfMonth
        ).length;

        res.json({
            success: true,
            data: {
                totalInstitutions: institutions.length,
                activeInstitutions: institutions.filter(i => i.isActive).length,
                newInstitutionsThisMonth,
                criticalAlerts: {
                    total: overdueCreditsCount + overdueInstallmentsCount,
                    overdueCredits: overdueCreditsCount,
                    overdueInstallments: overdueInstallmentsCount
                },
                portfolioDistribution,
                paymentMetrics: {
                    totalClients,
                    totalExpectedAmount: Math.round(totalExpectedAmount * 100) / 100,
                    totalPaidAmount: Math.round(totalPaidAmount * 100) / 100,
                    collectionRate,
                    onTimePaymentRate,
                    paidCreditsCount,
                    overdueCreditsCount,
                    overdueInstallmentsCount
                },
                institutions: institutions
                    .filter(i => i.isActive)
                    .map(i => ({
                        id: i._id,
                        name: i.name,
                        isActive: true,
                        status: 'Ativa',
                        value: volumeMap[i._id.toString()] || 0
                    }))
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   POST /api/institutions/my/logo
// @desc    Upload de logo da instituição
// @access  Private (Owner/Manager)
router.post('/my/logo', protect, authorize('owner', 'manager'), upload.single('logo'), auditAction('Institution', 'update_logo', 'medium'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'Nenhum arquivo de logo enviado'
            });
        }

        const logoUrl = req.file.path;

        const institution = await Institution.findById(req.user.institution._id);
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada' });
        }

        // Inicializar appearance se não existir
        if (!institution.settings) institution.settings = {};
        if (!institution.settings.appearance) institution.settings.appearance = {};

        institution.settings.appearance.logoUrl = logoUrl;
        await institution.save();

        res.json({
            success: true,
            message: 'Logo atualizado com sucesso',
            data: { logoUrl }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/institutions/subscription-requests/all
// @desc    Listar todos os pedidos de subscrição pendentes (Super Admin)
// @access  Private (Super Admin)
router.get('/subscription-requests/all', protect, authorize('super_admin'), async (req, res) => {
    try {
        const requests = await SubscriptionRequest.find({ status: 'pending' })
            .populate('institution', 'name email nuit')
            .populate('requestedBy', 'name email phone')
            .populate('packageId', 'name price durationDays features')
            .sort({ createdAt: -1 });

        res.json({
            success: true,
            data: requests
        });
    } catch (error) {
        console.error('Erro ao buscar pedidos de subscrição:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Pedidos da instituição actual
router.get('/my-subscription-requests', protect, async (req, res) => {
    try {
        const instId = req.institutionId || req.user?.activeInstitution?._id || req.user?.institution?._id || req.user?.institution;
        if (!instId) return res.json({ success: true, data: [] });

        const requests = await SubscriptionRequest.find({ institution: instId })
            .populate('packageId', 'name price durationDays features')
            .sort({ createdAt: -1 });

        res.json({ success: true, data: requests });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Submeter pedido de subscrição (Owner/Admin)
router.post('/subscription-request', protect, authorize('owner', 'admin'), uploadPaymentReceipt.single('proof'), handleSubmitSubscriptionRequest);

// Aprovar / Rejeitar pedido (Super Admin)
router.put('/subscription-request/:id/approve', protect, authorize('super_admin'), handleApproveSubscriptionRequest);
router.put('/subscription-request/:id/reject', protect, authorize('super_admin'), handleRejectSubscriptionRequest);

// Renovar/atribuir pacote e tempo de acesso diretamente a uma instituição (Super Admin)
router.put('/:id/subscription', protect, authorize('super_admin'), async (req, res) => {
    try {
        const { plan, packageId, durationDays, enabledFeatures, maxUsers, status } = req.body;
        const inst = await Institution.findById(req.params.id);
        if (!inst) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }

        await seedDefaultPackages();
        let pkg = null;
        if (packageId) {
            pkg = await SubscriptionPackage.findById(packageId);
        } else if (plan) {
            pkg = await SubscriptionPackage.findOne({ slug: String(plan).toLowerCase().trim() });
        }

        const days = Number(durationDays) || (plan === 'trial' ? 7 : pkg?.durationDays) || 30;
        const now = new Date();
        const newExpiresAt = status === 'expired'
            ? new Date(now.getTime() - 1000)
            : new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

        const resolvedFeatures = Array.isArray(enabledFeatures)
            ? enabledFeatures
            : pkg?.features || DEFAULT_FEATURES_BY_LEGACY_PLAN[plan] || ALL_FEATURE_CODES;

        const resolvedMaxUsers = maxUsers !== undefined && maxUsers !== null && maxUsers !== ''
            ? Number(maxUsers)
            : (pkg?.limits?.maxUsers ?? (plan === 'trial' ? 0 : inst.subscription?.maxUsers ?? 0));

        inst.subscription = {
            ...inst.subscription?.toObject?.(),
            plan: pkg?.slug || plan || inst.subscription?.plan || 'standard',
            packageId: pkg?._id || inst.subscription?.packageId || null,
            packageName: pkg?.name || (plan === 'trial' ? 'Período Experimental (7 Dias)' : plan) || inst.subscription?.packageName || 'Personalizado',
            enabledFeatures: resolvedFeatures,
            maxUsers: resolvedMaxUsers,
            status: status || 'active',
            expiresAt: newExpiresAt,
            lastPaymentDate: now,
        };
        if ((status || 'active') === 'active') {
            inst.isActive = true;
        }
        await inst.save();

        res.json({
            success: true,
            message: 'Subscrição e funcionalidades da instituição actualizadas com sucesso!',
            data: inst,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Activar/bloquear instituição (Super Admin)
router.put('/:id/status', protect, authorize('super_admin'), async (req, res) => {
    try {
        const { isActive } = req.body;
        const inst = await Institution.findById(req.params.id);
        if (!inst) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }
        inst.isActive = Boolean(isActive);
        if (inst.isActive && inst.subscription?.status === 'cancelled') {
            const now = new Date();
            const hasValidExpiry = inst.subscription.expiresAt && new Date(inst.subscription.expiresAt) > now;
            inst.subscription.status = hasValidExpiry ? 'active' : 'expired';
        }
        await inst.save();
        res.json({ success: true, data: inst });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Remover múltiplas instituições em lote (Super Admin — soft-archive se tiver histórico financeiro)
router.post('/batch-delete', protect, authorize('super_admin'), async (req, res) => {
    try {
        const { institutionIds } = req.body;
        if (!Array.isArray(institutionIds) || institutionIds.length === 0) {
            return res.status(400).json({ success: false, message: 'Nenhuma instituição selecionada para remoção.' });
        }

        let archivedCount = 0;
        let deletedCount = 0;
        let affectedUsers = 0;

        for (const id of institutionIds) {
            const hasCredits = await Credit.countDocuments({ institution: id });
            if (hasCredits > 0) {
                await Institution.findByIdAndUpdate(id, { isActive: false, 'subscription.status': 'cancelled' });
                const uRes = await User.updateMany({ institution: id, role: { $ne: 'super_admin' } }, { isBlocked: true });
                affectedUsers += uRes.modifiedCount || 0;
                archivedCount++;
            } else {
                const del = await Institution.findByIdAndDelete(id);
                if (del) deletedCount++;
                const uRes = await User.deleteMany({ institution: id });
                affectedUsers += uRes.deletedCount || 0;
            }
        }

        res.json({
            success: true,
            message: `${deletedCount} instituição(ões) removida(s) e ${archivedCount} arquivada(s) por possuírem histórico financeiro (${affectedUsers} utilizador(es) afectados).`,
            deletedCount,
            archivedCount
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Remover instituição individual (Super Admin — preserva histórico financeiro via arquivo)
router.delete('/:id', protect, authorize('super_admin'), async (req, res) => {
    try {
        const inst = await Institution.findById(req.params.id);
        if (!inst) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }

        const hasCredits = await Credit.countDocuments({ institution: inst._id });
        if (hasCredits > 0) {
            inst.isActive = false;
            if (inst.subscription) inst.subscription.status = 'cancelled';
            await inst.save();
            const blockRes = await User.updateMany({ institution: inst._id, role: { $ne: 'super_admin' } }, { isBlocked: true });
            return res.json({
                success: true,
                archived: true,
                message: `Instituição "${inst.name}" possui ${hasCredits} crédito(s) no histórico; foi arquivada/desactivada e ${blockRes.modifiedCount || 0} utilizador(es) foram bloqueados para preservar a integridade financeira.`
            });
        }

        await Institution.findByIdAndDelete(req.params.id);
        const userDelResult = await User.deleteMany({ institution: req.params.id });

        res.json({
            success: true,
            message: `Instituição "${inst.name}" e ${userDelResult.deletedCount || 0} utilizador(es) associados removidos com sucesso.`
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Resetar senha do proprietário da instituição para 'Password123' (Super Admin)
router.post('/:id/reset-password', protect, authorize('super_admin'), async (req, res) => {
    try {
        const inst = await Institution.findById(req.params.id);
        if (!inst) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }

        // Buscar proprietário da instituição
        let owner = null;
        if (inst.owner) {
            owner = await User.findById(inst.owner).select('+password');
        }
        if (!owner) {
            owner = await User.findOne({ institution: inst._id, role: 'owner' }).select('+password');
        }
        if (!owner) {
            owner = await User.findOne({ email: inst.email }).select('+password');
        }
        if (!owner) {
            owner = await User.findOne({ institution: inst._id, role: { $in: ['admin', 'manager'] } }).select('+password');
        }

        if (!owner) {
            return res.status(404).json({
                success: false,
                message: `Nenhum utilizador proprietário ou administrador encontrado para a instituição "${inst.name}".`
            });
        }

        owner.password = 'Password123';
        owner.mustChangePassword = true;
        await owner.save();

        res.json({
            success: true,
            message: `Palavra-passe de "${owner.name}" (${owner.email}) redefinida com sucesso para o padrão "Password123". No primeiro acesso, ser-lhe-á exigido definir uma nova senha.`,
            user: {
                _id: owner._id,
                name: owner.name,
                email: owner.email,
                mustChangePassword: true
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Resetar senhas em lote para 'Password123' (Super Admin)
router.post('/batch-reset-password', protect, authorize('super_admin'), async (req, res) => {
    try {
        const { institutionIds } = req.body;
        if (!Array.isArray(institutionIds) || institutionIds.length === 0) {
            return res.status(400).json({ success: false, message: 'Nenhuma instituição selecionada para reset de palavra-passe.' });
        }

        const institutions = await Institution.find({ _id: { $in: institutionIds } });
        let resetCount = 0;
        const processedUsers = new Set();

        for (const inst of institutions) {
            let owner = null;
            if (inst.owner) {
                owner = await User.findById(inst.owner).select('+password');
            }
            if (!owner) {
                owner = await User.findOne({ institution: inst._id, role: 'owner' }).select('+password');
            }
            if (!owner) {
                owner = await User.findOne({ email: inst.email }).select('+password');
            }
            if (!owner) {
                owner = await User.findOne({ institution: inst._id, role: { $in: ['admin', 'manager'] } }).select('+password');
            }

            if (owner && !processedUsers.has(String(owner._id))) {
                processedUsers.add(String(owner._id));
                owner.password = 'Password123';
                owner.mustChangePassword = true;
                await owner.save();
                resetCount++;
            }
        }

        res.json({
            success: true,
            message: `Palavra-passe redefinida com sucesso para "Password123" em ${resetCount} proprietário(s) de instituição. No primeiro acesso, cada utilizador deverá definir uma nova senha.`,
            resetCount
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

export default router;
