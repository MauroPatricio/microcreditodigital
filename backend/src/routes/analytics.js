import express from 'express';
import mongoose from 'mongoose';
import Credit from '../models/Credit.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';
import Installment from '../models/Installment.js';
import CashTransaction from '../models/CashTransaction.js';
import cashflowService from '../services/cashflowService.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';

const router = express.Router();
router.use(protect, requireFeature('dashboard'));

const toObjectId = (id) => (id && mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : id);

// @route   GET /api/analytics/dashboard
// @desc    Métricas do dashboard
// @access  Private (Manager/Owner/Admin/Financial/Auditor/SuperAdmin)
router.get('/dashboard', protect, authorize('manager', 'owner', 'admin', 'financial', 'auditor', 'super_admin'), async (req, res) => {
    try {
        const rawInstId = req.institutionId || req.user.institution?._id || req.user.institution;
        const institutionId = toObjectId(rawInstId);

        // Total de clientes
        const totalClients = await User.countDocuments({ role: 'client', institution: institutionId });
        const verifiedClients = await User.countDocuments({ role: 'client', isVerified: true, institution: institutionId });

        // Créditos activos / desembolsados (incluindo em atraso na exposição activa)
        const activeCredits = await Credit.find({ status: { $in: ['active', 'overdue', 'disbursed'] }, institution: institutionId });
        const totalActiveAmount = activeCredits.reduce((sum, credit) => sum + (credit.approvedAmount || credit.amount || 0), 0);

        // Créditos em atraso
        const overdueInstallments = await Installment.find({
            status: 'overdue',
            institution: institutionId
        });

        const overdueAmount = overdueInstallments.reduce((sum, inst) => sum + Math.max(0, (inst.totalAmount || 0) - (inst.paidAmount || 0)), 0);

        // Taxa de incumprimento (Créditos com parcelas vencidas / carteira desembolsada)
        const overdueCreditsIds = await Installment.distinct('credit', {
            status: { $ne: 'paid' },
            dueDate: { $lt: new Date() },
            institution: institutionId
        });
        const defaultedCredits = overdueCreditsIds.length;
        const totalDisbursedCreditsCount = await Credit.countDocuments({
            status: { $in: ['active', 'overdue', 'paid', 'defaulted', 'disbursed'] },
            institution: institutionId
        });
        const defaultRate = totalDisbursedCreditsCount > 0 ? (defaultedCredits / totalDisbursedCreditsCount) * 100 : 0;

        // Receita total (juros recebidos) via CashTransaction
        const jurosTxs = await CashTransaction.find({ category: 'juros', institution: institutionId });
        const totalRevenue = jurosTxs.reduce((sum, tx) => sum + tx.amount, 0);

        // Dinheiro disponível no Caixa
        const currentBalance = institutionId ? await cashflowService.getCurrentBalance(institutionId) : 0;

        // Créditos pendentes de aprovação
        const pendingCredits = await Credit.countDocuments({ status: 'pending', institution: institutionId });

        // Créditos do mês
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        const creditsThisMonth = await Credit.countDocuments({
            institution: institutionId,
            createdAt: { $gte: startOfMonth },
            status: { $ne: 'rejected' }
        });

        const paymentsThisMonth = await Payment.find({
            institution: institutionId,
            createdAt: { $gte: startOfMonth },
            status: { $in: ['confirmed', 'completed'] }
        });

        const revenueThisMonth = paymentsThisMonth.reduce((sum, payment) => sum + payment.amount, 0);

        // Calcular PAR (Portfolio At Risk)
        const totalActiveBalance = activeCredits.reduce((sum, credit) => sum + Math.max(0, (credit.totalPayable || credit.approvedAmount || 0) - (credit.totalPaid || 0)), 0);
        const par = totalActiveBalance > 0 ? Math.min(100, (overdueAmount / totalActiveBalance) * 100) : 0;

        // Total recuperado (Global)
        const totalRecoveredRes = await Credit.aggregate([
            { $match: { institution: institutionId } },
            { $group: { _id: null, total: { $sum: "$totalPaid" } } }
        ]);
        const totalRecovered = totalRecoveredRes[0]?.total || 0;

        // Rendimento mensal de juros (estimado pelos pagamentos)
        const jurosThisMonthTxs = await CashTransaction.find({
            category: 'juros',
            institution: institutionId,
            date: { $gte: startOfMonth }
        });
        const monthlyInterestIncome = jurosThisMonthTxs.reduce((sum, tx) => sum + tx.amount, 0);

        // Performance por Agente
        const agentPerformance = await Credit.aggregate([
            { $match: { institution: institutionId, agent: { $exists: true } } },
            {
                $group: {
                    _id: "$agent",
                    activeLoans: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
                    totalAmount: { $sum: "$approvedAmount" },
                    totalPaid: { $sum: "$totalPaid" }
                }
            },
            { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'agentInfo' } },
            { $unwind: "$agentInfo" },
            {
                $project: {
                    agentName: "$agentInfo.name",
                    activeLoans: 1,
                    totalAmount: 1,
                    recoveryRate: { $cond: [{ $gt: ["$totalAmount", 0] }, { $divide: ["$totalPaid", "$totalAmount"] }, 0] }
                }
            },
            { $sort: { recoveryRate: -1 } },
            { $limit: 5 }
        ]);

        // Total de utilizadores (excluindo clientes)
        const totalUsers = await User.countDocuments({ institution: institutionId, role: { $ne: 'client' } });
        const activeUsers = await User.countDocuments({ institution: institutionId, role: { $ne: 'client' }, isBlocked: false });
        const activeAgents = await User.countDocuments({ institution: institutionId, role: 'agent', isBlocked: false });
        const activeRepresentatives = await User.countDocuments({ institution: institutionId, role: 'representative', isBlocked: false });
        const newClients = await User.countDocuments({ institution: institutionId, role: 'client', createdAt: { $gte: startOfMonth } });

        // Produção por agente (soma de créditos ativos/pagos por agente)
        const agentProduction = await Credit.aggregate([
            { $match: { institution: institutionId, status: { $in: ['active', 'paid'] } } },
            { $lookup: { from: 'users', localField: 'agent', foreignField: '_id', as: 'agentInfo' } },
            { $unwind: "$agentInfo" },
            { $match: { "agentInfo.role": "agent" } },
            { $group: { _id: "$agent", name: { $first: "$agentInfo.name" }, total: { $sum: "$approvedAmount" } } },
            { $sort: { total: -1 } }
        ]);

        // Produção por representante (soma de créditos ativos/pagos por criador representante)
        const representativeProduction = await Credit.aggregate([
            { $match: { institution: institutionId, status: { $in: ['active', 'paid'] } } },
            { $lookup: { from: 'users', localField: 'createdBy', foreignField: '_id', as: 'repInfo' } },
            { $unwind: "$repInfo" },
            { $match: { "repInfo.role": "representative" } },
            { $group: { _id: "$createdBy", name: { $first: "$repInfo.name" }, total: { $sum: "$approvedAmount" } } },
            { $sort: { total: -1 } }
        ]);

        // KPI: Canais de Transferência mais solicitados nos desembolsos (VISA, e-Mola, M-Pesa, mKesh, etc.)
        const channelLabels = {
            mpesa: 'M-Pesa',
            emola: 'e-Mola',
            mkesh: 'mKesh',
            visa: 'VISA',
            bank_transfer: 'Transferência Bancária',
            cash: 'Dinheiro',
            cheque: 'Cheque'
        };
        const channelAgg = await Credit.aggregate([
            {
                $match: {
                    institution: institutionId,
                    disbursementMethod: { $exists: true, $ne: null, $ne: '' },
                    status: { $in: ['active', 'paid', 'overdue', 'defaulted', 'disbursed'] }
                }
            },
            {
                $group: {
                    _id: '$disbursementMethod',
                    count: { $sum: 1 },
                    totalAmount: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } }
                }
            },
            { $sort: { count: -1, totalAmount: -1 } }
        ]);

        const totalDisbursementCount = channelAgg.reduce((sum, item) => sum + (item.count || 0), 0);
        const channelMap = new Map(channelAgg.map((item) => [item._id, item]));
        const coreChannels = ['mpesa', 'emola', 'mkesh', 'visa'];
        const extraChannels = channelAgg.map((item) => item._id).filter((key) => !coreChannels.includes(key));
        const disbursementChannels = [...coreChannels, ...extraChannels]
            .map((method) => {
                const entry = channelMap.get(method);
                const count = entry?.count || 0;
                const totalAmount = Math.round(((entry?.totalAmount || 0)) * 100) / 100;
                const percentage = totalDisbursementCount > 0 ? Math.round((count / totalDisbursementCount) * 1000) / 10 : 0;
                return {
                    method,
                    label: channelLabels[method] || method,
                    count,
                    totalAmount,
                    percentage
                };
            })
            .sort((a, b) => b.count - a.count || b.totalAmount - a.totalAmount);

        res.json({
            success: true,
            data: {
                clients: {
                    total: totalClients,
                    verified: verifiedClients
                },
                portfolio: {
                    activeCredits: activeCredits.length,
                    totalActiveAmount: Math.round(totalActiveAmount * 100) / 100,
                    overdueCredits: overdueInstallments.length,
                    overdueAmount: Math.round(overdueAmount * 100) / 100,
                    par: Math.round(par * 100) / 100,
                    totalRecovered: Math.round(totalRecovered * 100) / 100,
                    currentBalance: Math.round(currentBalance * 100) / 100
                },
                performance: {
                    defaultRate: Math.round(defaultRate * 100) / 100,
                    defaultedCredits: defaultedCredits,
                    totalRevenue: Math.round(totalRevenue * 100) / 100,
                    pendingApprovals: pendingCredits,
                    agentPerformance
                },
                monthly: {
                    creditsIssued: creditsThisMonth,
                    revenue: Math.round(revenueThisMonth * 100) / 100,
                    interestIncome: Math.round(monthlyInterestIncome * 100) / 100
                },
                disbursementChannels,
                topDisbursementChannel: disbursementChannels.find((c) => c.count > 0) || null,
                adminMetrics: {
                    totalUsers,
                    activeUsers,
                    activeAgents,
                    activeRepresentatives,
                    newClients,
                    agentProduction,
                    representativeProduction
                }
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao obter métricas',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/portfolio
// @desc    Análise de carteira
// @access  Private (Manager/Owner)
router.get('/portfolio', protect, authorize('manager', 'owner', 'super_admin'), async (req, res) => {
    try {
        const credits = await Credit.find({
            ...(req.institutionId || req.user.institution?._id ? { institution: req.institutionId || req.user.institution._id } : {}),
            status: { $in: ['active', 'paid', 'defaulted'] }
        });

        // Agrupar por status
        const byStatus = credits.reduce((acc, credit) => {
            acc[credit.status] = (acc[credit.status] || 0) + 1;
            return acc;
        }, {});

        // Agrupar por faixa de valor
        const byRange = {
            '1000-5000': 0,
            '5001-10000': 0,
            '10001-20000': 0,
            '20001+': 0
        };

        credits.forEach(credit => {
            const amount = credit.approvedAmount;
            if (amount <= 5000) byRange['1000-5000']++;
            else if (amount <= 10000) byRange['5001-10000']++;
            else if (amount <= 20000) byRange['10001-20000']++;
            else byRange['20001+']++;
        });

        res.json({
            success: true,
            data: {
                totalCredits: credits.length,
                byStatus,
                byRange
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao analisar carteira',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/revenue
// @desc    Análise de receita
// @access  Private (Manager/Owner)
router.get('/revenue', protect, authorize('manager', 'owner', 'super_admin'), async (req, res) => {
    try {
        const { months = 6 } = req.query;

        const monthsAgo = new Date();
        monthsAgo.setMonth(monthsAgo.getMonth() - parseInt(months));

        const payments = await Payment.find({
            ...(req.institutionId || req.user.institution?._id ? { institution: req.institutionId || req.user.institution._id } : {}),
            status: { $in: ['confirmed', 'completed'] },
            createdAt: { $gte: monthsAgo }
        });

        // Agrupar por mês
        const revenueByMonth = {};

        payments.forEach(payment => {
            const month = payment.createdAt.toISOString().slice(0, 7);
            revenueByMonth[month] = (revenueByMonth[month] || 0) + payment.amount;
        });

        res.json({
            success: true,
            data: {
                revenueByMonth,
                totalRevenue: payments.reduce((sum, p) => sum + p.amount, 0)
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao analisar receita',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/global
// @desc    Métricas globais multi-instituição
// @access  Private (Owner/SuperAdmin)
router.get('/global', protect, authorize('owner', 'super_admin'), async (req, res) => {
    try {
        const Institution = (await import('../models/Institution.js')).default;

        // 1. Buscar todas as instituições do dono
        const institutions = await Institution.find({ owner: req.user._id });

        if (institutions.length === 0) {
            return res.json({
                success: true,
                data: {
                    aggregate: {
                        totalStartups: 0,
                        totalActiveLoans: 0,
                        totalActiveValue: 0,
                        totalRevenue: 0,
                        globalDefaultRate: 0
                    },
                    breakdown: []
                }
            });
        }

        const breakdown = [];
        let aggActiveLoans = 0;
        let aggActiveValue = 0;
        let aggRevenue = 0;
        let aggTotalCredits = 0;
        let aggDefaultedCredits = 0;

        // 2. Iterar e calcular métricas para cada uma
        // (Poderia ser otimizado com aggregation framework, mas loop é ok para < 50 filiais)
        for (const inst of institutions) {
            const instId = inst._id;

            // Créditos Ativos
            const activeCredits = await Credit.find({ status: 'active', institution: instId });
            const activeValue = activeCredits.reduce((sum, c) => sum + c.approvedAmount, 0);

            // Receita
            const payments = await Payment.find({ status: { $in: ['confirmed', 'completed'] }, institution: instId });
            const revenue = payments.reduce((sum, p) => sum + p.amount, 0);

            // Inadimplência
            const defaultedCount = await Credit.countDocuments({ status: 'defaulted', institution: instId });
            const totalCount = await Credit.countDocuments({ status: { $ne: 'pending' }, institution: instId });
            const defaultRate = totalCount > 0 ? (defaultedCount / totalCount) * 100 : 0;

            // Clientes
            const clientCount = await User.countDocuments({ role: 'client', institution: instId });

            breakdown.push({
                id: instId,
                name: inst.name,
                activeLoans: activeCredits.length,
                activeValue,
                revenue,
                defaultRate,
                clients: clientCount
            });

            // Agregação
            aggActiveLoans += activeCredits.length;
            aggActiveValue += activeValue;
            aggRevenue += revenue;
            aggTotalCredits += totalCount;
            aggDefaultedCredits += defaultedCount;
        }

        const globalDefaultRate = aggTotalCredits > 0 ? (aggDefaultedCredits / aggTotalCredits) * 100 : 0;

        res.json({
            success: true,
            data: {
                aggregate: {
                    totalBranches: institutions.length,
                    totalActiveLoans: aggActiveLoans,
                    totalActiveValue: Math.round(aggActiveValue * 100) / 100,
                    totalRevenue: Math.round(aggRevenue * 100) / 100,
                    globalDefaultRate: Math.round(globalDefaultRate * 100) / 100
                },
                breakdown: breakdown.sort((a, b) => b.revenue - a.revenue) // Ordenar por receita
            }
        });

    } catch (error) {
        console.error('Global Analytics Error:', error);
        res.status(500).json({
            success: false,
            message: 'Erro ao obter métricas globais',
            error: error.message
        });
    }
});

// @route   GET /api/analytics/agent-summary
// @desc    Resumo operacional diário do agente/operador no terreno
// @access  Private (Agent, Representative, Manager, Owner)
router.get('/agent-summary', protect, async (req, res) => {
    try {
        const institutionId = req.institutionId || req.user.institution?._id || req.user.institution;
        const isAgent = ['agent', 'representative'].includes(req.user.role);

        // Clientes vinculados ao agente (ou da instituição caso ainda não tenha próprios)
        const myClientsCount = await User.countDocuments({
            role: 'client',
            institution: institutionId,
            ...(isAgent ? { registeredBy: req.user._id } : {})
        });
        const totalInstClients = await User.countDocuments({ role: 'client', institution: institutionId });
        const displayClientsCount = myClientsCount > 0 ? myClientsCount : totalInstClients;

        // Cobranças pendentes para hoje ou em atraso
        const endOfToday = new Date();
        endOfToday.setHours(23, 59, 59, 999);
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const overdueInsts = await Installment.find({
            institution: institutionId,
            status: { $in: ['pending', 'overdue', 'partially_paid'] },
            dueDate: { $lte: endOfToday }
        }).populate({
            path: 'credit',
            select: 'agent status'
        });

        // Filtrar pelas atribuições do agente se aplicável
        const relevantInsts = overdueInsts.filter(inst => {
            if (!inst.credit) return false;
            if (isAgent && inst.credit.agent && String(inst.credit.agent) !== String(req.user._id)) {
                return false;
            }
            return true;
        });

        const overdueCount = relevantInsts.length;
        const overdueAmount = relevantInsts.reduce((sum, inst) => sum + Math.max((inst.totalAmount || 0) - (inst.paidAmount || 0), 0), 0);

        // Pagamentos recolhidos hoje
        const todayPayments = await Payment.find({
            institution: institutionId,
            createdAt: { $gte: startOfToday },
            status: { $in: ['confirmed', 'completed', 'pending'] }
        });

        const myTodayPayments = todayPayments.filter(p => {
            if (isAgent) {
                return String(p.metadata?.registeredBy) === String(req.user._id) || String(p.confirmedBy) === String(req.user._id);
            }
            return true;
        });

        const collectedToday = (myTodayPayments.length > 0 ? myTodayPayments : todayPayments)
            .reduce((sum, p) => sum + (p.amount || 0), 0);

        // Créditos ativos
        const activeCreditsCount = await Credit.countDocuments({
            institution: institutionId,
            status: 'active',
            ...(isAgent ? { agent: req.user._id } : {})
        });

        res.json({
            success: true,
            data: {
                clientsCount: displayClientsCount,
                overdueCount,
                overdueAmount: Math.round(overdueAmount * 100) / 100,
                collectedToday: Math.round(collectedToday * 100) / 100,
                activeCreditsCount
            }
        });
    } catch (error) {
        console.error('Agent Summary Error:', error);
        res.status(500).json({
            success: false,
            message: 'Erro ao carregar resumo do agente',
            error: error.message
        });
    }
});

export default router;
