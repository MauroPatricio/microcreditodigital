import express from 'express';
import mongoose from 'mongoose';
import CashTransaction from '../models/CashTransaction.js';
import Institution from '../models/Institution.js';
import cashflowService from '../services/cashflowService.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';

const router = express.Router();
router.use(protect, authorize('owner', 'manager', 'admin', 'financial', 'auditor', 'super_admin'), requireFeature('cashflow'));

const toObjectId = (id) => (id && mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : id);

// @route   GET /api/cashflow/balance
// @desc    Obter saldo atual em caixa
router.get('/balance', async (req, res) => {
    try {
        const institutionId = req.institutionId || req.user?.institution?._id || req.user.institution;
        const balance = institutionId ? await cashflowService.getCurrentBalance(institutionId) : 0;
        res.json({ success: true, data: { balance: Number(balance) || 0 } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao obter saldo', error: error.message });
    }
});

// @route   GET /api/cashflow/summary
// @desc    Resumo financeiro do mês (saldo inicial, entradas, saídas, saldo final)
router.get('/summary', async (req, res) => {
    try {
        const { month, year } = req.query;
        const now = new Date();
        const m = parseInt(month) || now.getMonth() + 1;
        const y = parseInt(year) || now.getFullYear();

        const startOfMonth = new Date(y, m - 1, 1);
        const endOfMonth = new Date(y, m, 0, 23, 59, 59, 999);

        const rawInstId = req.institutionId || req.user?.institution?._id || req.user.institution;
        const institutionId = toObjectId(rawInstId);

        // Saldo Inicial = Base da Instituição + todas as entradas até ao início do mês - todas as saídas
        const institution = await Institution.findById(institutionId).select('settings.initialBalance');
        const baseInitialBalance = institution?.settings?.initialBalance || 0;
        
        // Obter o saldo acumulado (rollover) até ao primeiro segundo do mês corrente
        const saldoInicial = await cashflowService.getCurrentBalance(institutionId, startOfMonth);

        // Transações do mês corrente
        const monthTx = await CashTransaction.aggregate([
            { $match: { institution: institutionId, date: { $gte: startOfMonth, $lte: endOfMonth } } },
            {
                $group: {
                    _id: null,
                    totalEntradas: {
                        $sum: { $cond: [{ $eq: ['$type', 'entrada'] }, '$amount', 0] }
                    },
                    totalSaidas: {
                        $sum: { $cond: [{ $eq: ['$type', 'saida'] }, '$amount', 0] }
                    }
                }
            }
        ]);

        const totalEntradas = monthTx[0]?.totalEntradas || 0;
        const totalSaidas = monthTx[0]?.totalSaidas || 0;
        const saldoFinal = saldoInicial + totalEntradas - totalSaidas;

        // Entradas por categoria
        const entradasByCategory = await CashTransaction.aggregate([
            {
                $match: {
                    institution: institutionId,
                    type: 'entrada',
                    date: { $gte: startOfMonth, $lte: endOfMonth }
                }
            },
            { $group: { _id: '$category', amount: { $sum: '$amount' }, count: { $sum: 1 } } }
        ]);

        // Saídas por categoria
        const saidasByCategory = await CashTransaction.aggregate([
            {
                $match: {
                    institution: institutionId,
                    type: 'saida',
                    date: { $gte: startOfMonth, $lte: endOfMonth }
                }
            },
            { $group: { _id: '$category', amount: { $sum: '$amount' }, count: { $sum: 1 } } }
        ]);

        res.json({
            success: true,
            data: {
                period: { month: m, year: y },
                saldoInicial,
                baseInitialBalance: baseInitialBalance,
                totalEntradas,
                totalSaidas,
                saldoFinal,
                entradasByCategory,
                saidasByCategory
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao calcular resumo de caixa', error: error.message });
    }
});

// @route   PUT /api/cashflow/initial-balance
// @desc    Configurar saldo inicial de caixa
// @access  Private (Owner/Manager/Admin/Financial)
router.put('/initial-balance', protect, authorize('owner', 'manager', 'admin', 'financial', 'super_admin'), auditAction('Institution', 'update_initial_balance', 'high'), async (req, res) => {
    try {
        const { initialBalance } = req.body;
        const parsedBalance = parseFloat(initialBalance);

        if (initialBalance === undefined || initialBalance === null || isNaN(parsedBalance) || parsedBalance < 0) {
            return res.status(400).json({ success: false, message: 'Saldo inicial inválido (deve ser >= 0)' });
        }

        const institution = await Institution.findByIdAndUpdate(
            req.institutionId || req.user?.institution?._id || req.user.institution,
            { 'settings.initialBalance': parseFloat(initialBalance) },
            { new: true, select: 'settings.initialBalance name' }
        );

        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada' });
        }

        res.json({
            success: true,
            message: `Saldo inicial definido em ${parseFloat(initialBalance).toLocaleString()} MT`,
            data: { initialBalance: institution.settings.initialBalance }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao definir saldo inicial', error: error.message });
    }
});

// @route   GET /api/cashflow/transactions
// @desc    Listar transações com filtros
router.get('/transactions', async (req, res) => {
    try {
        const { page = 1, limit = 30, type, category, startDate, endDate } = req.query;
        const query = { institution: req.institutionId || req.user?.institution?._id || req.user.institution };

        if (type) query.type = type;
        if (category) query.category = category;
        if (startDate || endDate) {
            query.date = {};
            if (startDate) query.date.$gte = new Date(startDate);
            if (endDate) query.date.$lte = new Date(endDate + 'T23:59:59');
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const [transactions, total] = await Promise.all([
            CashTransaction.find(query)
                .sort({ date: -1 })
                .skip(skip)
                .limit(parseInt(limit))
                .populate('createdBy', 'name'),
            CashTransaction.countDocuments(query)
        ]);

        res.json({
            success: true,
            data: { transactions, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao listar transações', error: error.message });
    }
});

// @route   POST /api/cashflow/transaction
// @desc    Registar nova transação (entrada/saída manual)
router.post('/transaction', protect, authorize('owner', 'manager', 'admin', 'financial', 'super_admin'), auditAction('CashTransaction', 'create', 'high'), async (req, res) => {
    try {
        const { type, category, amount, description, paymentMethod, date, reference } = req.body;
        const numAmount = parseFloat(amount);

        if (!type || !category || isNaN(numAmount) || numAmount <= 0) {
            return res.status(400).json({ success: false, message: 'Tipo, categoria e montante positivo são obrigatórios' });
        }

        const tx = await CashTransaction.create({
            institution: req.institutionId || req.user?.institution?._id || req.user.institution,
            type,
            category,
            amount: Math.round(numAmount * 100) / 100,
            description,
            paymentMethod,
            date: date ? new Date(date) : new Date(),
            reference,
            createdBy: req.user._id
        });

        res.status(201).json({ success: true, data: tx });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao registar transação', error: error.message });
    }
});

// @route   PUT /api/cashflow/transaction/:id
// @desc    Livro-razão imutável — edição directa proibida (use lançamento de ajuste/estorno)
router.put('/transaction/:id', protect, authorize('owner', 'manager', 'admin', 'financial', 'super_admin'), async (req, res) => {
    return res.status(403).json({
        success: false,
        message: 'Os lançamentos de caixa são imutáveis para conformidade financeira. Registe um movimento de ajuste/estorno em vez de alterar o lançamento.'
    });
});

// @route   DELETE /api/cashflow/transaction/:id
// @desc    Livro-razão imutável — eliminação directa proibida (use lançamento de estorno)
router.delete('/transaction/:id', protect, authorize('owner', 'manager', 'admin', 'financial', 'super_admin'), async (req, res) => {
    return res.status(403).json({
        success: false,
        message: 'Os lançamentos de caixa não podem ser eliminados para preservar a pista de auditoria. Registe um movimento de estorno.'
    });
});

// @route   GET /api/cashflow/daily-balance
// @desc    Saldo diário para gráficos
router.get('/daily-balance', async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const now = new Date();
        const start = startDate ? new Date(startDate) : new Date(now.getFullYear(), now.getMonth(), 1);
        const end = endDate ? new Date(endDate) : new Date(now.getFullYear(), now.getMonth() + 1, 0);

        const txs = await CashTransaction.aggregate([
            {
                $match: {
                    institution: toObjectId(req.institutionId || req.user?.institution?._id || req.user.institution),
                    date: { $gte: start, $lte: end }
                }
            },
            {
                $group: {
                    _id: {
                        year: { $year: '$date' },
                        month: { $month: '$date' },
                        day: { $dayOfMonth: '$date' }
                    },
                    entradas: { $sum: { $cond: [{ $eq: ['$type', 'entrada'] }, '$amount', 0] } },
                    saidas: { $sum: { $cond: [{ $eq: ['$type', 'saida'] }, '$amount', 0] } }
                }
            },
            { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
        ]);

        res.json({ success: true, data: txs });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao calcular saldo diário', error: error.message });
    }
});

export default router;
