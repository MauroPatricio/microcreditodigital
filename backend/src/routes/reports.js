import express from 'express';
import mongoose from 'mongoose';
import Credit from '../models/Credit.js';
import User from '../models/User.js';
import Payment from '../models/Payment.js';
import Installment from '../models/Installment.js';
import CashTransaction from '../models/CashTransaction.js';
import Institution from '../models/Institution.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';
import * as XLSX from 'xlsx';

const router = express.Router();

// Proteger todas as rotas de relatórios por autenticação, role autorizado e feature do pacote
router.use(
    protect,
    authorize('owner', 'manager', 'admin', 'financial', 'auditor', 'super_admin'),
    requireFeature('reports')
);

const resolveInstObjectId = (req) => {
    const rawId = req.institutionId || req.user?.activeInstitution?._id || req.user?.institution?._id || req.user?.institution;
    if (!rawId) return null;
    return mongoose.Types.ObjectId.isValid(rawId) ? new mongoose.Types.ObjectId(rawId) : rawId;
};

const CONFIRMED_PAYMENT_STATUSES = ['confirmed', 'completed'];
const DISBURSED_CREDIT_STATUSES = ['active', 'overdue', 'paid', 'defaulted', 'disbursed'];

// @route   GET /api/reports/credit-performance
// @desc    Relatório de performance de créditos
// @access  Private (Owner/Manager/Admin/Financial/Auditor)
router.get('/credit-performance', async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const instId = resolveInstObjectId(req);

        const match = { institution: instId };
        if (startDate && endDate) {
            match.createdAt = {
                $gte: new Date(startDate),
                $lte: new Date(endDate)
            };
        }

        const creditsByStatus = await Credit.aggregate([
            { $match: match },
            {
                $group: {
                    _id: '$status',
                    count: { $sum: 1 },
                    totalAmount: { $sum: '$amount' }
                }
            }
        ]);

        const volumeStats = await Credit.aggregate([
            { $match: match },
            {
                $group: {
                    _id: null,
                    totalCredits: { $sum: 1 },
                    totalAmount: { $sum: '$amount' },
                    avgAmount: { $avg: '$amount' }
                }
            }
        ]);

        const creditsByMonth = await Credit.aggregate([
            { $match: match },
            {
                $group: {
                    _id: {
                        year: { $year: '$createdAt' },
                        month: { $month: '$createdAt' }
                    },
                    count: { $sum: 1 },
                    amount: { $sum: '$amount' }
                }
            },
            { $sort: { '_id.year': 1, '_id.month': 1 } },
            { $limit: 12 }
        ]);

        res.json({
            success: true,
            data: {
                byStatus: creditsByStatus,
                volume: volumeStats[0] || { totalCredits: 0, totalAmount: 0, avgAmount: 0 },
                timeline: creditsByMonth
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar relatório de performance',
            error: error.message
        });
    }
});

// @route   GET /api/reports/default-analysis
// @desc    Análise de inadimplência baseada em Installments reais
// @access  Private (Owner/Manager/Admin/Financial/Auditor)
router.get('/default-analysis', async (req, res) => {
    try {
        const instId = resolveInstObjectId(req);
        const now = new Date();

        const overdueCredits = await Installment.aggregate([
            {
                $match: {
                    institution: instId,
                    dueDate: { $lt: now },
                    status: { $in: ['pending', 'overdue', 'partially_paid'] }
                }
            },
            {
                $lookup: {
                    from: 'credits',
                    localField: 'credit',
                    foreignField: '_id',
                    as: 'creditInfo'
                }
            },
            { $unwind: '$creditInfo' },
            { $match: { 'creditInfo.status': { $in: ['active', 'overdue', 'disbursed', 'defaulted'] } } },
            {
                $lookup: {
                    from: 'users',
                    localField: 'creditInfo.client',
                    foreignField: '_id',
                    as: 'clientInfo'
                }
            },
            { $unwind: { path: '$clientInfo', preserveNullAndEmptyArrays: true } },
            {
                $group: {
                    _id: '$credit',
                    clientName: { $first: '$clientInfo.name' },
                    totalOverdue: {
                        $sum: { $max: [0, { $subtract: ['$totalAmount', { $ifNull: ['$paidAmount', 0] }] }] }
                    },
                    overdueCount: { $sum: 1 },
                    oldestDueDate: { $min: '$dueDate' }
                }
            },
            {
                $addFields: {
                    daysOverdue: {
                        $max: [
                            0,
                            {
                                $dateDiff: {
                                    startDate: '$oldestDueDate',
                                    endDate: now,
                                    unit: 'day'
                                }
                            }
                        ]
                    }
                }
            },
            { $sort: { daysOverdue: -1 } }
        ]);

        const totalCredits = await Credit.countDocuments({
            institution: instId,
            status: { $in: DISBURSED_CREDIT_STATUSES }
        });
        const defaultRate = totalCredits > 0 ? (overdueCredits.length / totalCredits) * 100 : 0;
        const totalOverdueAmount = Math.round(overdueCredits.reduce((sum, credit) => sum + (credit.totalOverdue || 0), 0) * 100) / 100;

        const overdueDistribution = {
            '0-30': overdueCredits.filter(c => c.daysOverdue <= 30).length,
            '31-60': overdueCredits.filter(c => c.daysOverdue > 30 && c.daysOverdue <= 60).length,
            '61-90': overdueCredits.filter(c => c.daysOverdue > 60 && c.daysOverdue <= 90).length,
            '90+': overdueCredits.filter(c => c.daysOverdue > 90).length
        };

        res.json({
            success: true,
            data: {
                defaultRate: defaultRate.toFixed(2),
                totalOverdueAmount,
                overdueCredits: overdueCredits.slice(0, 10),
                distribution: overdueDistribution
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar análise de inadimplência',
            error: error.message
        });
    }
});

// @route   GET /api/reports/financial-summary
// @desc    Resumo financeiro
// @access  Private (Owner/Manager/Admin/Financial/Auditor)
router.get('/financial-summary', async (req, res) => {
    try {
        const instId = resolveInstObjectId(req);

        const totalLent = await Credit.aggregate([
            { $match: { institution: instId, status: { $in: DISBURSED_CREDIT_STATUSES } } },
            { $group: { _id: null, total: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
        ]);

        const totalReceived = await Payment.aggregate([
            { $match: { institution: instId, status: { $in: CONFIRMED_PAYMENT_STATUSES } } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);

        const interestCash = await CashTransaction.aggregate([
            { $match: { institution: instId, category: { $in: ['juros', 'multa'] } } },
            { $group: { _id: null, totalInterest: { $sum: '$amount' } } }
        ]);

        const paymentMethods = await Payment.aggregate([
            { $match: { institution: instId, status: { $in: CONFIRMED_PAYMENT_STATUSES } } },
            {
                $group: {
                    _id: '$paymentMethod',
                    count: { $sum: 1 },
                    amount: { $sum: '$amount' }
                }
            }
        ]);

        res.json({
            success: true,
            data: {
                totalLent: Math.round((totalLent[0]?.total || 0) * 100) / 100,
                totalReceived: Math.round((totalReceived[0]?.total || 0) * 100) / 100,
                interestRevenue: Math.round((interestCash[0]?.totalInterest || 0) * 100) / 100,
                paymentMethods
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar resumo financeiro',
            error: error.message
        });
    }
});

// @route   GET /api/reports/client-statistics
// @desc    Estatísticas de clientes
// @access  Private (Owner/Manager/Admin/Financial/Auditor)
router.get('/client-statistics', async (req, res) => {
    try {
        const instId = resolveInstObjectId(req);
        const match = { institution: instId };

        const totalClients = await User.countDocuments({ ...match, role: 'client' });

        const lastMonth = new Date();
        lastMonth.setMonth(lastMonth.getMonth() - 1);

        const newClients = await User.countDocuments({
            ...match,
            role: 'client',
            createdAt: { $gte: lastMonth }
        });

        const activeClients = await Credit.distinct('client', {
            ...match,
            status: { $in: ['active', 'overdue', 'disbursed'] }
        });

        const confidenceDistribution = await User.aggregate([
            { $match: { ...match, role: 'client' } },
            {
                $bucket: {
                    groupBy: { $ifNull: ['$riskProfile.score', 500] },
                    boundaries: [0, 200, 400, 600, 800, 1001],
                    default: 'outros',
                    output: { count: { $sum: 1 } }
                }
            }
        ]);

        res.json({
            success: true,
            data: {
                totalClients,
                newClients,
                activeClients: activeClients.length,
                confidenceDistribution
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar estatísticas de clientes',
            error: error.message
        });
    }
});

// @route   GET /api/reports/approval-metrics
// @desc    Métricas de aprovação
// @access  Private (Owner/Manager/Admin/Financial/Auditor)
router.get('/approval-metrics', async (req, res) => {
    try {
        const instId = resolveInstObjectId(req);
        const match = { institution: instId };

        const totalRequests = await Credit.countDocuments(match);
        const statusCount = await Credit.aggregate([
            { $match: match },
            { $group: { _id: '$status', count: { $sum: 1 } } }
        ]);

        const approvedTotal = statusCount
            .filter(s => ['approved', 'active', 'overdue', 'paid', 'disbursed'].includes(s._id))
            .reduce((sum, s) => sum + s.count, 0);
        const rejected = statusCount.find(s => s._id === 'rejected')?.count || 0;
        const approvalRate = totalRequests > 0 ? (approvedTotal / totalRequests) * 100 : 0;
        const rejectionRate = totalRequests > 0 ? (rejected / totalRequests) * 100 : 0;

        const avgAnalysisTime = await Credit.aggregate([
            { $match: { ...match, status: { $in: ['approved', 'active', 'paid', 'rejected'] } } },
            {
                $project: {
                    analysisTime: { $subtract: ['$updatedAt', '$createdAt'] }
                }
            },
            { $group: { _id: null, avgTime: { $avg: '$analysisTime' } } }
        ]);

        const avgTimeInHours = avgAnalysisTime[0]?.avgTime
            ? Math.round(avgAnalysisTime[0].avgTime / (1000 * 60 * 60))
            : 0;

        res.json({
            success: true,
            data: {
                totalRequests,
                approvalRate: approvalRate.toFixed(2),
                rejectionRate: rejectionRate.toFixed(2),
                avgAnalysisTime: avgTimeInHours,
                statusBreakdown: statusCount
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar métricas de aprovação',
            error: error.message
        });
    }
});

// @route   GET /api/reports/onboarding-funnel
// @desc    Funil de conversão de onboarding
// @access  Private
router.get('/onboarding-funnel', async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const instId = resolveInstObjectId(req);
        const match = { institution: instId };
        if (startDate && endDate) {
            match.createdAt = { $gte: new Date(startDate), $lte: new Date(endDate) };
        }

        const totalRegistrations = await User.countDocuments({ ...match, role: 'client' });
        const withDocs = await User.countDocuments({
            ...match,
            role: 'client',
            identityDocument: { $exists: true, $ne: '' }
        });
        const withCreditRequest = await Credit.distinct('client', match);
        const approvedCredits = await Credit.countDocuments({
            ...match,
            status: { $in: ['approved', 'active', 'paid', 'overdue', 'disbursed'] }
        });
        const disbursedCredits = await Credit.countDocuments({
            ...match,
            status: { $in: DISBURSED_CREDIT_STATUSES }
        });

        res.json({
            success: true,
            data: {
                steps: [
                    { name: 'Cadastros', count: totalRegistrations },
                    { name: 'Documentação', count: withDocs },
                    { name: 'Solicitações', count: withCreditRequest.length },
                    { name: 'Aprovações', count: approvedCredits },
                    { name: 'Desembolsos', count: disbursedCredits }
                ]
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar funil de onboarding',
            error: error.message
        });
    }
});

// @route   GET /api/reports/agent-performance
// @desc    Performance de agentes (onboarding e créditos)
// @access  Private
router.get('/agent-performance', async (req, res) => {
    try {
        const instId = resolveInstObjectId(req);
        const agentStats = await User.aggregate([
            { $match: { institution: instId, role: { $in: ['agent', 'representative'] } } },
            {
                $lookup: {
                    from: 'users',
                    localField: '_id',
                    foreignField: 'registeredBy',
                    as: 'clients'
                }
            },
            {
                $lookup: {
                    from: 'credits',
                    let: { agentId: '$_id' },
                    pipeline: [
                        {
                            $lookup: {
                                from: 'users',
                                localField: 'client',
                                foreignField: '_id',
                                as: 'clientInfo'
                            }
                        },
                        { $unwind: '$clientInfo' },
                        {
                            $match: {
                                $expr: {
                                    $or: [
                                        { $eq: ['$agent', '$$agentId'] },
                                        { $eq: ['$createdBy', '$$agentId'] },
                                        { $eq: ['$clientInfo.registeredBy', '$$agentId'] }
                                    ]
                                }
                            }
                        }
                    ],
                    as: 'agentCredits'
                }
            },
            {
                $project: {
                    name: 1,
                    clientCount: { $size: '$clients' },
                    creditCount: { $size: '$agentCredits' },
                    totalVolume: { $sum: '$agentCredits.amount' }
                }
            },
            { $sort: { creditCount: -1 } }
        ]);

        res.json({
            success: true,
            data: agentStats
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar performance de agentes',
            error: error.message
        });
    }
});

// ============================================================
// RELATÓRIO MENSAL COMPLETO
// ============================================================
router.get('/monthly', async (req, res) => {
    try {
        const { month, year } = req.query;
        const now = new Date();
        const m = parseInt(month) || now.getMonth() + 1;
        const y = parseInt(year) || now.getFullYear();

        const startOfMonth = new Date(y, m - 1, 1);
        const endOfMonth = new Date(y, m, 0, 23, 59, 59, 999);
        const instId = resolveInstObjectId(req);
        const institutionFilter = { institution: instId };

        const creditosDoMes = await Credit.aggregate([
            {
                $match: {
                    ...institutionFilter,
                    status: { $in: DISBURSED_CREDIT_STATUSES },
                    createdAt: { $gte: startOfMonth, $lte: endOfMonth }
                }
            },
            { $group: { _id: null, total: { $sum: 1 }, valor: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
        ]);

        const creditosAtivos = await Credit.aggregate([
            { $match: { ...institutionFilter, status: { $in: ['approved', 'active', 'overdue', 'disbursed'] } } },
            { $group: { _id: null, total: { $sum: 1 }, valor: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
        ]);

        const creditosLiquidados = await Credit.aggregate([
            {
                $match: {
                    ...institutionFilter,
                    status: { $in: ['paid', 'liquidated'] },
                    updatedAt: { $gte: startOfMonth, $lte: endOfMonth }
                }
            },
            { $group: { _id: null, total: { $sum: 1 }, valor: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
        ]);

        const creditosEmAtraso = await Credit.aggregate([
            { $match: { ...institutionFilter, status: { $in: ['overdue', 'defaulted'] } } },
            { $group: { _id: null, total: { $sum: 1 }, valor: { $sum: { $ifNull: ['$remainingBalance', '$amount'] } } } }
        ]);

        const pagamentosDoMes = await Payment.aggregate([
            {
                $match: {
                    institution: instId,
                    status: { $in: CONFIRMED_PAYMENT_STATUSES },
                    createdAt: { $gte: startOfMonth, $lte: endOfMonth }
                }
            },
            {
                $group: {
                    _id: null,
                    totalArrecadado: { $sum: '$amount' },
                    count: { $sum: 1 }
                }
            }
        ]);

        const cashProfitMonth = await CashTransaction.aggregate([
            {
                $match: {
                    institution: instId,
                    category: { $in: ['juros', 'multa'] },
                    date: { $gte: startOfMonth, $lte: endOfMonth }
                }
            },
            {
                $group: {
                    _id: '$category',
                    total: { $sum: '$amount' }
                }
            }
        ]);
        const totalJurosMes = cashProfitMonth.find(c => c._id === 'juros')?.total || 0;
        const totalMultasMes = cashProfitMonth.find(c => c._id === 'multa')?.total || 0;

        const novosClientes = await User.countDocuments({
            ...institutionFilter,
            role: 'client',
            createdAt: { $gte: startOfMonth, $lte: endOfMonth }
        });

        const totalClientes = await User.countDocuments({ ...institutionFilter, role: 'client', isBlocked: { $ne: true } });

        const clientesInadimplentes = await Credit.distinct('client', {
            ...institutionFilter,
            status: { $in: ['overdue', 'defaulted'] }
        });

        const melhoresPagadores = await Payment.aggregate([
            {
                $match: {
                    institution: instId,
                    status: { $in: CONFIRMED_PAYMENT_STATUSES },
                    createdAt: { $gte: startOfMonth, $lte: endOfMonth }
                }
            },
            {
                $lookup: { from: 'users', localField: 'client', foreignField: '_id', as: 'clientInfo' }
            },
            { $unwind: { path: '$clientInfo', preserveNullAndEmptyArrays: true } },
            {
                $group: {
                    _id: '$client',
                    nome: { $first: { $ifNull: ['$clientInfo.name', 'Cliente'] } },
                    totalPago: { $sum: '$amount' },
                    numeroPagamentos: { $sum: 1 }
                }
            },
            { $sort: { totalPago: -1 } },
            { $limit: 10 }
        ]);

        const lucroBruto = Math.round((totalJurosMes + totalMultasMes) * 100) / 100;

        res.json({
            success: true,
            data: {
                period: { month: m, year: y },
                creditosDoMes: { total: creditosDoMes[0]?.total || 0, valor: creditosDoMes[0]?.valor || 0 },
                creditosAtivos: { total: creditosAtivos[0]?.total || 0, valor: creditosAtivos[0]?.valor || 0 },
                creditosLiquidados: { total: creditosLiquidados[0]?.total || 0, valor: creditosLiquidados[0]?.valor || 0 },
                creditosEmAtraso: { total: creditosEmAtraso[0]?.total || 0, valor: creditosEmAtraso[0]?.valor || 0 },
                pagamentos: {
                    totalArrecadado: pagamentosDoMes[0]?.totalArrecadado || 0,
                    totalJuros: totalJurosMes,
                    totalMultas: totalMultasMes,
                    count: pagamentosDoMes[0]?.count || 0
                },
                clientes: { novos: novosClientes, total: totalClientes, inadimplentes: clientesInadimplentes.length },
                lucroBruto,
                taxaInadimplencia: creditosAtivos[0]?.total > 0
                    ? ((creditosEmAtraso[0]?.total || 0) / creditosAtivos[0].total * 100).toFixed(2)
                    : '0.00',
                melhoresPagadores
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao gerar relatório mensal', error: error.message });
    }
});

// ============================================================
// RELATÓRIO TRIMESTRAL
// ============================================================
router.get('/quarterly', async (req, res) => {
    try {
        const { quarter, year } = req.query;
        const now = new Date();
        const y = parseInt(year) || now.getFullYear();
        const q = parseInt(quarter) || Math.ceil((now.getMonth() + 1) / 3);

        const quarterMonths = {
            1: [1, 2, 3],
            2: [4, 5, 6],
            3: [7, 8, 9],
            4: [10, 11, 12]
        };
        const months = quarterMonths[q] || [1, 2, 3];
        const startOfQ = new Date(y, months[0] - 1, 1);
        const endOfQ = new Date(y, months[2], 0, 23, 59, 59, 999);

        const prevQ = q === 1 ? 4 : q - 1;
        const prevY = q === 1 ? y - 1 : y;
        const prevMonths = quarterMonths[prevQ];
        const startOfPrevQ = new Date(prevY, prevMonths[0] - 1, 1);
        const endOfPrevQ = new Date(prevY, prevMonths[2], 0, 23, 59, 59, 999);

        const instId = resolveInstObjectId(req);
        const instFilter = { institution: instId };

        const monthlyBreakdown = await Promise.all(months.map(async (mNum) => {
            const startM = new Date(y, mNum - 1, 1);
            const endM = new Date(y, mNum, 0, 23, 59, 59, 999);

            const credits = await Credit.aggregate([
                { $match: { ...instFilter, status: { $in: DISBURSED_CREDIT_STATUSES }, createdAt: { $gte: startM, $lte: endM } } },
                { $group: { _id: null, count: { $sum: 1 }, valor: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
            ]);
            const payments = await Payment.aggregate([
                { $match: { institution: instId, status: { $in: CONFIRMED_PAYMENT_STATUSES }, createdAt: { $gte: startM, $lte: endM } } },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]);
            const overdue = await Credit.countDocuments({ ...instFilter, status: { $in: ['overdue', 'defaulted'] }, createdAt: { $lte: endM } });

            return {
                month: mNum,
                creditsConceded: credits[0]?.count || 0,
                volumeConceded: credits[0]?.valor || 0,
                collected: payments[0]?.total || 0,
                overdue
            };
        }));

        const qtCredits = await Credit.aggregate([
            { $match: { ...instFilter, status: { $in: DISBURSED_CREDIT_STATUSES }, createdAt: { $gte: startOfQ, $lte: endOfQ } } },
            { $group: { _id: null, count: { $sum: 1 }, valor: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
        ]);
        const qtPayments = await Payment.aggregate([
            { $match: { institution: instId, status: { $in: CONFIRMED_PAYMENT_STATUSES }, createdAt: { $gte: startOfQ, $lte: endOfQ } } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);
        const qtProfit = await CashTransaction.aggregate([
            { $match: { institution: instId, category: { $in: ['juros', 'multa'] }, date: { $gte: startOfQ, $lte: endOfQ } } },
            { $group: { _id: '$category', total: { $sum: '$amount' } } }
        ]);

        const prevQCredits = await Credit.aggregate([
            { $match: { ...instFilter, status: { $in: DISBURSED_CREDIT_STATUSES }, createdAt: { $gte: startOfPrevQ, $lte: endOfPrevQ } } },
            { $group: { _id: null, count: { $sum: 1 }, valor: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
        ]);
        const prevQPayments = await Payment.aggregate([
            { $match: { institution: instId, status: { $in: CONFIRMED_PAYMENT_STATUSES }, createdAt: { $gte: startOfPrevQ, $lte: endOfPrevQ } } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);

        const agentPerformance = await User.aggregate([
            { $match: { ...instFilter, role: { $in: ['agent', 'representative'] } } },
            {
                $lookup: {
                    from: 'credits',
                    let: { agentId: '$_id' },
                    pipeline: [
                        {
                            $lookup: { from: 'users', localField: 'client', foreignField: '_id', as: 'clientInfo' }
                        },
                        { $unwind: '$clientInfo' },
                        {
                            $match: {
                                $expr: {
                                    $or: [
                                        { $eq: ['$agent', '$$agentId'] },
                                        { $eq: ['$createdBy', '$$agentId'] },
                                        { $eq: ['$clientInfo.registeredBy', '$$agentId'] }
                                    ]
                                },
                                createdAt: { $gte: startOfQ, $lte: endOfQ }
                            }
                        }
                    ],
                    as: 'agentCredits'
                }
            },
            {
                $project: {
                    name: 1,
                    creditCount: { $size: '$agentCredits' },
                    totalVolume: { $sum: '$agentCredits.amount' }
                }
            },
            { $match: { creditCount: { $gt: 0 } } },
            { $sort: { totalVolume: -1 } }
        ]);

        const creditsByType = await Credit.aggregate([
            { $match: { ...instFilter, createdAt: { $gte: startOfQ, $lte: endOfQ } } },
            { $group: { _id: '$purpose', count: { $sum: 1 }, valor: { $sum: '$amount' } } }
        ]);

        const currentVolume = qtCredits[0]?.valor || 0;
        const prevVolume = prevQCredits[0]?.valor || 0;
        const crescimento = prevVolume > 0 ? (((currentVolume - prevVolume) / prevVolume) * 100).toFixed(2) : 'N/A';

        res.json({
            success: true,
            data: {
                period: { quarter: q, year: y },
                months,
                monthlyBreakdown,
                totals: {
                    creditsConceded: qtCredits[0]?.count || 0,
                    volumeConceded: qtCredits[0]?.valor || 0,
                    collected: qtPayments[0]?.total || 0,
                    juros: qtProfit.find(p => p._id === 'juros')?.total || 0,
                    multas: qtProfit.find(p => p._id === 'multa')?.total || 0
                },
                previousQuarter: {
                    quarter: prevQ, year: prevY,
                    creditsConceded: prevQCredits[0]?.count || 0,
                    volumeConceded: prevQCredits[0]?.valor || 0,
                    collected: prevQPayments[0]?.total || 0
                },
                crescimentoVolume: crescimento,
                agentPerformance,
                creditsByType
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao gerar relatório trimestral', error: error.message });
    }
});

// Helper comum para montar operações BdM sem queries N+1 e com campos reais
const buildBomOperations = async (instId, startOfMonth, endOfMonth) => {
    const operations = await Credit.find({
        institution: instId,
        status: { $in: DISBURSED_CREDIT_STATUSES },
        $or: [
            { disbursedAt: { $gte: startOfMonth, $lte: endOfMonth } },
            { disbursedAt: null, createdAt: { $gte: startOfMonth, $lte: endOfMonth } }
        ]
    })
        .populate('client', 'name phone address identityDocument isPEP')
        .populate({ path: 'installments' })
        .sort({ disbursedAt: 1, createdAt: 1 })
        .lean();

    const creditIds = operations.map(op => op._id);
    const paymentsByCreditAgg = creditIds.length > 0
        ? await Payment.aggregate([
            { $match: { credit: { $in: creditIds }, status: { $in: CONFIRMED_PAYMENT_STATUSES } } },
            { $group: { _id: '$credit', totalPaid: { $sum: '$amount' } } }
        ])
        : [];
    const paidMap = new Map(paymentsByCreditAgg.map(p => [String(p._id), p.totalPaid]));

    const now = new Date();
    const periodicityMap = {
        daily: 'Diário',
        weekly: 'Semanal',
        biweekly: 'Quinzenal',
        monthly: 'Mensal'
    };

    return operations.map((credit, idx) => {
        const principal = credit.approvedAmount || credit.amount || 0;
        const totalPayable = credit.totalPayable || principal;
        const paid = Math.max(credit.totalPaid || 0, paidMap.get(String(credit._id)) || 0);
        const creditoEmDivida = credit.remainingBalance !== undefined && credit.remainingBalance !== null
            ? Math.max(0, credit.remainingBalance)
            : Math.max(0, totalPayable - paid);

        const overdueInstallments = (credit.installments || []).filter(
            i => ['overdue', 'pending', 'partially_paid'].includes(i.status) && new Date(i.dueDate) < now
        );
        const creditoEmAtraso = Math.round(
            overdueInstallments.reduce((s, i) => s + Math.max(0, (i.totalAmount || 0) - (i.paidAmount || 0)), 0) * 100
        ) / 100;
        const diasAtraso = overdueInstallments.length > 0
            ? Math.max(0, Math.floor((now - new Date(Math.min(...overdueInstallments.map(i => new Date(i.dueDate))))) / (1000 * 60 * 60 * 24)))
            : 0;

        return {
            numero: idx + 1,
            nomeCliente: credit.client?.name || 'N/A',
            dataDesembolso: credit.disbursedAt || credit.createdAt,
            montanteDesembolso: principal,
            finalidade: credit.purpose || 'consumo',
            valorPrestacao: credit.monthlyPayment || (credit.term ? Math.round((totalPayable / credit.term) * 100) / 100 : totalPayable),
            periodicidade: periodicityMap[credit.periodicity] || credit.periodicity || 'Mensal',
            prazoReembolso: credit.term || 1,
            taxaJuro: credit.interestRate || 0,
            creditoEmDivida: Math.round(creditoEmDivida * 100) / 100,
            creditoEmAtraso,
            diasAtraso,
            ppes: (credit.isPEP || credit.client?.isPEP) ? 'Sim' : 'Não'
        };
    });
};

// ============================================================
// RELATÓRIO FORMATO BDM (Banco de Moçambique)
// ============================================================
router.get('/bom', async (req, res) => {
    try {
        const { month, year } = req.query;
        const now = new Date();
        const m = parseInt(month) || now.getMonth() + 1;
        const y = parseInt(year) || now.getFullYear();
        const startOfMonth = new Date(y, m - 1, 1);
        const endOfMonth = new Date(y, m, 0, 23, 59, 59, 999);
        const instId = resolveInstObjectId(req);

        const [institution, operationsWithDetails] = await Promise.all([
            Institution.findById(instId),
            buildBomOperations(instId, startOfMonth, endOfMonth)
        ]);

        res.json({
            success: true,
            data: {
                period: { month: m, year: y, label: `${String(m).padStart(2, '0')}/${y}` },
                institution: {
                    name: institution?.name || '',
                    address: typeof institution?.address === 'object'
                        ? `${institution.address.street || ''}, ${institution.address.city || ''}`
                        : (institution?.address || ''),
                    province: institution?.address?.province || institution?.province || 'MAPUTO',
                    phone: institution?.phone || '',
                    email: institution?.email || '',
                    workers: institution?.workers || 2,
                    startDate: institution?.createdAt,
                    manager: institution?.managerName || ''
                },
                operations: operationsWithDetails,
                totals: {
                    totalOperacoes: operationsWithDetails.length,
                    totalDesembolsado: operationsWithDetails.reduce((s, o) => s + o.montanteDesembolso, 0),
                    totalEmDivida: operationsWithDetails.reduce((s, o) => s + o.creditoEmDivida, 0),
                    totalEmAtraso: operationsWithDetails.reduce((s, o) => s + o.creditoEmAtraso, 0)
                }
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao gerar relatório BdM', error: error.message });
    }
});

// ============================================================
// EXPORT EXCEL — RELATÓRIO MENSAL
// ============================================================
router.get('/monthly/excel', async (req, res) => {
    try {
        const { month, year } = req.query;
        const now = new Date();
        const m = parseInt(month) || now.getMonth() + 1;
        const y = parseInt(year) || now.getFullYear();
        const startOfMonth = new Date(y, m - 1, 1);
        const endOfMonth = new Date(y, m, 0, 23, 59, 59, 999);
        const instId = resolveInstObjectId(req);

        const [credits, payments, institution] = await Promise.all([
            Credit.find({ institution: instId, createdAt: { $gte: startOfMonth, $lte: endOfMonth } })
                .populate('client', 'name phone')
                .sort({ createdAt: 1 }),
            Payment.find({
                institution: instId,
                status: { $in: CONFIRMED_PAYMENT_STATUSES },
                createdAt: { $gte: startOfMonth, $lte: endOfMonth }
            })
                .populate('client', 'name')
                .populate('credit', 'loanNumber')
                .sort({ createdAt: 1 }),
            Institution.findById(instId)
        ]);

        const monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

        const wb = XLSX.utils.book_new();

        const resumoData = [
            [`RELATÓRIO MENSAL DE MICROCRÉDITO — ${monthNames[m - 1].toUpperCase()} ${y}`],
            [`Instituição: ${institution?.name || ''}`],
            [],
            ['RESUMO DO PERÍODO'],
            ['Indicador', 'Quantidade', 'Valor (MT)'],
            ['Créditos no Mês', credits.length, credits.reduce((s, c) => s + (c.approvedAmount || c.amount || 0), 0)],
            ['Pagamentos Recebidos', payments.length, payments.reduce((s, p) => s + (p.amount || 0), 0)],
        ];
        const wsResumo = XLSX.utils.aoa_to_sheet(resumoData);
        XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo');

        const creditRows = [
            ['Nº', 'Cliente', 'Telefone', 'Finalidade', 'Valor (MT)', 'Taxa Juro (%)', 'Prazo', 'Periodicidade', 'Data', 'Estado']
        ];
        credits.forEach((c, i) => {
            creditRows.push([
                i + 1,
                c.client?.name || '',
                c.client?.phone || '',
                c.purpose || '',
                c.approvedAmount || c.amount || 0,
                c.interestRate,
                c.term,
                c.periodicity || 'monthly',
                new Date(c.createdAt).toLocaleDateString('pt-MZ'),
                c.status
            ]);
        });
        const wsCredits = XLSX.utils.aoa_to_sheet(creditRows);
        XLSX.utils.book_append_sheet(wb, wsCredits, 'Créditos');

        const payRows = [['Nº', 'Cliente', 'Crédito', 'Valor (MT)', 'Método', 'Data']];
        payments.forEach((p, i) => {
            payRows.push([
                i + 1,
                p.client?.name || '',
                p.credit?.loanNumber || '',
                p.amount,
                p.paymentMethod || '',
                new Date(p.createdAt).toLocaleDateString('pt-MZ')
            ]);
        });
        const wsPay = XLSX.utils.aoa_to_sheet(payRows);
        XLSX.utils.book_append_sheet(wb, wsPay, 'Pagamentos');

        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Disposition', `attachment; filename="relatorio-mensal-${m}-${y}.xlsx"`);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buf);
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao gerar Excel mensal', error: error.message });
    }
});

// ============================================================
// EXPORT EXCEL — RELATÓRIO BDM
// ============================================================
router.get('/bom/excel', async (req, res) => {
    try {
        const { month, year } = req.query;
        const now = new Date();
        const m = parseInt(month) || now.getMonth() + 1;
        const y = parseInt(year) || now.getFullYear();
        const startOfMonth = new Date(y, m - 1, 1);
        const endOfMonth = new Date(y, m, 0, 23, 59, 59, 999);
        const instId = resolveInstObjectId(req);

        const [institution, operations] = await Promise.all([
            Institution.findById(instId),
            buildBomOperations(instId, startOfMonth, endOfMonth)
        ]);

        const wb = XLSX.utils.book_new();
        const addressText = typeof institution?.address === 'object'
            ? `${institution.address.street || ''}, ${institution.address.city || ''}`
            : (institution?.address || '');

        const headerData = [
            ['', 'BANCO DE MOÇAMBIQUE'],
            ['', 'DEPARTAMENTO DE SUPERVISÃO PRUDENCIAL'],
            ['', 'REPORTE PERIÓDICO DE INFORMAÇÕES DE'],
            ['', 'INSTITUIÇÕES SUJEITAS À MONITORIZAÇÃO'],
            [],
            [`PERÍODO DE REPORTE:`, `${String(m).padStart(2, '0')}/${y}`],
            [`DATA:`, new Date().toLocaleDateString('pt-MZ')],
            [],
            ['1. IDENTIFICAÇÃO DA INSTITUIÇÃO'],
            ['Denominação:', institution?.name || ''],
            ['Endereço:', addressText],
            ['Província:', institution?.address?.province || institution?.province || 'MAPUTO'],
            ['Telefone:', institution?.phone || ''],
            ['Fax:', '', 'E-mail:', institution?.email || ''],
            ['Nº de Trabalhadores:', institution?.workers || 2],
            ['Data de Início das Actividades:', institution?.createdAt ? new Date(institution.createdAt).toLocaleDateString('pt-MZ') : ''],
            ['Nome do Responsável pela Gestão da Instituição:', institution?.managerName || ''],
            []
        ];

        const ws = XLSX.utils.aoa_to_sheet(headerData);

        const tableHeaders = [
            'Nº da Operação (1)',
            'Nome do Cliente (2)',
            'Data de Desembolso (3)',
            'Montante do Desembolso (4)',
            'Finalidade do Crédito (5)',
            'Valor da Prestação (6)',
            'Periodicidade dos Pagamentos (7)',
            'Prazo de Reembolso (8)',
            'Taxa de Juro (9)',
            'Crédito em Dívida (10)',
            'Crédito em Atraso (11)',
            'Dias em Atraso (12)',
            'PPEs (13)'
        ];

        const startRow = headerData.length;
        XLSX.utils.sheet_add_aoa(ws, [tableHeaders], { origin: { r: startRow, c: 0 } });

        const rows = operations.map((op) => [
            op.numero,
            op.nomeCliente,
            op.dataDesembolso ? new Date(op.dataDesembolso).toLocaleDateString('pt-MZ') : '',
            op.montanteDesembolso,
            op.finalidade,
            op.valorPrestacao,
            op.periodicidade,
            op.prazoReembolso,
            `${op.taxaJuro}%`,
            op.creditoEmDivida,
            op.creditoEmAtraso,
            op.diasAtraso,
            op.ppes
        ]);

        XLSX.utils.sheet_add_aoa(ws, rows, { origin: { r: startRow + 1, c: 0 } });

        const totalDisbursed = operations.reduce((s, o) => s + o.montanteDesembolso, 0);
        const totalDue = operations.reduce((s, o) => s + o.creditoEmDivida, 0);
        const totalOverdue = operations.reduce((s, o) => s + o.creditoEmAtraso, 0);

        const totalRow = startRow + 1 + rows.length;
        XLSX.utils.sheet_add_aoa(ws, [
            ['', '', 'TOTAL', totalDisbursed, '', '', '', '', '', totalDue, totalOverdue, '', '']
        ], { origin: { r: totalRow, c: 0 } });

        const notasRow = totalRow + 3;
        const notas = [
            ['Notas Explicativas:'],
            ['1- Número da operação de crédito'],
            ['2- Nome do cliente'],
            ['3- Data do desembolso inicial'],
            ['4- Valor do crédito concedido'],
            ['5- Finalidade do crédito desembolsado, designadamente para empresa, consumo ou habitação.'],
            ['6- Montante da prestação periódica para amortização do crédito'],
            ['7- Forma de pagamento, acordada, designadamente diário, semanal, mensal ou anual.'],
            ['8- Prazo de reembolso contratado'],
            ['9- Percentagem da taxa jura aplicada ao crédito'],
            ['10- Montante do crédito desembolsado que falta pagar.'],
            ['11- Montante da prestação em atraso incluindo capital e juros.'],
            ['12- Dias em atraso do pagamento da prestação.'],
            ['13- Crédito concedido a pessoa politicamente exposta.']
        ];
        XLSX.utils.sheet_add_aoa(ws, notas, { origin: { r: notasRow, c: 0 } });

        ws['!cols'] = [
            { wch: 12 }, { wch: 25 }, { wch: 18 }, { wch: 20 }, { wch: 20 },
            { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 12 }, { wch: 18 },
            { wch: 18 }, { wch: 14 }, { wch: 10 }
        ];

        XLSX.utils.book_append_sheet(wb, ws, 'Reporte BdM');

        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Disposition', `attachment; filename="reporte-bdm-${String(m).padStart(2, '0')}-${y}.xlsx"`);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buf);
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao gerar Excel BdM', error: error.message });
    }
});

export default router;
