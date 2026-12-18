import express from 'express';
import User from '../models/User.js';
import Credit from '../models/Credit.js';
import Institution from '../models/Institution.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';
import { 
    evaluateClientLimit, 
    reviewCreditLimitProposal, 
    getClientEffectiveLimit 
} from '../services/creditLimitService.js';

const router = express.Router();

// Todas as rotas de risco são protegidas para operadores autorizados (funcionalidade Premium)
router.use(
    protect,
    requireFeature('risk_management'),
    authorize('owner', 'manager', 'admin', 'supervisor', 'super_admin', 'analyst', 'auditor')
);

/**
 * @route   GET /api/risk/credit-limits
 * @desc    Listar clientes com detalhes de risco e limites de crédito
 * @access  Private (Staff)
 */
router.get('/credit-limits', async (req, res) => {
    try {
        const instId = req.institutionId || req.user.institution?._id || req.user.institution;
        const institution = await Institution.findById(instId);
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada' });
        }

        const simConfig = institution.settings?.creditSimulator || {};
        const defaultInitialLimit = simConfig.newClientLimit || simConfig.initialAmount || 2000;
        const maxRecurring = simConfig.recurringClientMaxLimit || simConfig.maxAmount || 20000;

        const { search, tier, status } = req.query;
        const query = { role: 'client' };

        if (req.user.role !== 'super_admin' || instId) {
            query.institution = instId;
        }

        if (tier) {
            query['creditLimit.tier'] = tier;
        }

        if (status === 'proposed') {
            query['creditLimit.proposalStatus'] = 'proposed';
        } else if (status === 'suspended') {
            query['creditLimit.increaseSuspended'] = true;
        }

        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { phone: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { identityDocument: { $regex: search, $options: 'i' } }
            ];
        }

        const clients = await User.find(query)
            .select('name phone email identityDocument creditLimit riskProfile professionalInfo createdAt')
            .sort({ 'creditLimit.proposalStatus': -1, updatedAt: -1 })
            .limit(100);

        const clientsWithMetrics = clients.map(client => {
            const cl = client.creditLimit || {};
            const currentLimit = cl.current && cl.current > 0 ? cl.current : defaultInitialLimit;

            return {
                _id: client._id,
                name: client.name,
                phone: client.phone,
                email: client.email,
                identityDocument: client.identityDocument,
                createdAt: client.createdAt,
                monthlyIncome: client.professionalInfo?.monthlyIncome || 0,
                tier: cl.tier || 'level_1',
                tierLabel: cl.tierLabel || 'Nível 1 — Novo Cliente',
                initialLimit: defaultInitialLimit,
                currentLimit,
                maxAllowedLimit: maxRecurring,
                totalPaidCreditsCount: cl.totalPaidCreditsCount || 0,
                onTimePaymentRate: cl.onTimePaymentRate !== undefined ? cl.onTimePaymentRate : 100,
                delinquencyHistoryCount: cl.delinquencyHistoryCount || 0,
                lastEvaluatedAt: cl.lastEvaluatedAt || client.createdAt,
                nextEligibilityDate: cl.nextEligibilityDate,
                proposedLimit: cl.proposedLimit,
                proposalStatus: cl.proposalStatus || 'none',
                proposalRationale: cl.proposalRationale,
                increaseSuspended: Boolean(cl.increaseSuspended),
                suspensionReason: cl.suspensionReason,
                history: cl.history || []
            };
        });

        res.json({
            success: true,
            data: clientsWithMetrics,
            institutionConfig: {
                initialLimit: defaultInitialLimit,
                maxRecurring,
                stepAmount: simConfig.stepAmount || 100
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * @route   POST /api/risk/credit-limits/:clientId/evaluate
 * @desc    Executar reavaliação imediata de limites para um cliente
 * @access  Private (Staff)
 */
router.post('/credit-limits/:clientId/evaluate', async (req, res) => {
    try {
        const instId = req.institutionId || req.user.institution?._id || req.user.institution;
        const result = await evaluateClientLimit(req.params.clientId, instId);

        res.json({
            success: true,
            message: 'Avaliação concluída com sucesso',
            data: result
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * @route   POST /api/risk/credit-limits/:clientId/review
 * @desc    Operador aprova, rejeita ou ajusta proposta de limite de crédito
 * @access  Private (Owner, Manager, Admin, Supervisor)
 */
router.post(
    '/credit-limits/:clientId/review',
    authorize('owner', 'manager', 'admin', 'supervisor', 'super_admin'),
    auditAction('CreditLimit', 'review', 'critical'),
    async (req, res) => {
        try {
            const { action, newLimit, rationale } = req.body;
            const updatedLimit = await reviewCreditLimitProposal(req.params.clientId, {
                action,
                newLimit,
                rationale,
                reviewerUser: req.user
            });

            res.json({
                success: true,
                message: `Decisão de limite (${action}) registada com sucesso!`,
                data: updatedLimit
            });
        } catch (error) {
            res.status(400).json({ success: false, message: error.message });
        }
    }
);

/**
 * @route   GET /api/risk/reports
 * @desc    Relatórios e Indicadores de Risco e Limites de Crédito
 * @access  Private (Staff)
 */
router.get('/reports', async (req, res) => {
    try {
        const instId = req.institutionId || req.user.institution?._id || req.user.institution;
        const instQuery = req.user.role === 'super_admin' && !instId ? {} : { institution: instId };

        const allClients = await User.find({ role: 'client', ...instQuery });
        const totalClients = allClients.length;

        const level1Count = allClients.filter(c => (c.creditLimit?.tier || 'level_1') === 'level_1').length;
        const level2Count = allClients.filter(c => c.creditLimit?.tier === 'level_2').length;
        const level3Count = allClients.filter(c => c.creditLimit?.tier === 'level_3').length;

        const pendingProposalsCount = allClients.filter(c => c.creditLimit?.proposalStatus === 'proposed').length;
        const suspendedIncreasesCount = allClients.filter(c => c.creditLimit?.increaseSuspended).length;

        // Análise de créditos por prazo
        const credits = await Credit.find(instQuery);
        const totalCredits = credits.length;
        const paidCreditsCount = credits.filter(c => c.status === 'paid').length;
        const defaultedCount = credits.filter(c => c.status === 'defaulted').length;
        const activeCredits = credits.filter(c => c.status === 'active');

        // Exposição total ativa
        const totalPortfolioExposure = activeCredits.reduce((sum, c) => sum + (c.remainingBalance || c.amount || 0), 0);

        // Créditos por prazo (15, 21, 30 dias)
        const term15Count = credits.filter(c => c.term === 15).length;
        const term21Count = credits.filter(c => c.term === 21).length;
        const term30Count = credits.filter(c => c.term === 30).length;
        const otherTermsCount = credits.filter(c => ![15, 21, 30].includes(c.term)).length;

        const defaultRate = totalCredits > 0 
            ? Math.round((defaultedCount / totalCredits) * 100 * 10) / 10 
            : 0;

        res.json({
            success: true,
            data: {
                clients: {
                    total: totalClients,
                    level1: level1Count,
                    level2: level2Count,
                    level3: level3Count,
                    pendingProposals: pendingProposalsCount,
                    suspendedIncreases: suspendedIncreasesCount
                },
                portfolio: {
                    totalExposure: totalPortfolioExposure,
                    totalCredits,
                    paidCreditsCount,
                    defaultedCount,
                    defaultRate
                },
                termsDistribution: {
                    days15: term15Count,
                    days21: term21Count,
                    days30: term30Count,
                    others: otherTermsCount
                }
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

export default router;
