/**
 * confidence.js
 * Rotas para cálculo e consulta de Nível de Confiança (Premium)
 */
import express from 'express';
import multer from 'multer';
import path from 'path';
import { protect, authorize } from '../middleware/auth.js';
import User from '../models/User.js';
import Credit from '../models/Credit.js';
import Installment from '../models/Installment.js';
import { calculateConfidence, getRiskRecommendation, simulateOnboardingRisk } from '../services/confidenceService.js';

const router = express.Router();

const uploadIncomeStatement = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    fileFilter: (req, file, cb) => {
        const allowedExts = ['.pdf', '.xlsx', '.xls', '.csv', '.jpg', '.jpeg', '.png'];
        const allowedMimes = [
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-excel',
            'text/csv',
            'application/csv',
            'image/jpeg',
            'image/jpg',
            'image/png'
        ];
        const ext = path.extname(file.originalname || '').toLowerCase();
        if (allowedMimes.includes(String(file.mimetype || '').toLowerCase()) || allowedExts.includes(ext)) {
            return cb(null, true);
        }
        return cb(new Error('Formato inválido. Envie PDF, Excel, CSV ou Imagem (máx. 10MB).'));
    }
});

// @route   POST /api/confidence/simulate-onboarding
// @desc    Simular risco inicial do cliente com base nos dados e extrato/movimentos
// @access  Private (Staff)
router.post(
    '/simulate-onboarding',
    protect,
    authorize('agent', 'manager', 'owner', 'super_admin', 'admin', 'representative', 'analyst', 'supervisor'),
    (req, res, next) => {
        uploadIncomeStatement.single('incomeStatement')(req, res, (err) => {
            if (err) {
                return res.status(400).json({ success: false, message: err.message });
            }
            next();
        });
    },
    async (req, res) => {
        try {
            let profile = {};
            if (req.body?.profile) {
                profile = typeof req.body.profile === 'string'
                    ? JSON.parse(req.body.profile)
                    : req.body.profile;
            } else if (req.body && typeof req.body === 'object') {
                profile = req.body;
            }

            const result = await simulateOnboardingRisk(profile, req.file || null);
            res.json({ success: true, data: result });
        } catch (error) {
            console.error('Erro na simulação inicial de risco:', error);
            res.status(400).json({
                success: false,
                message: 'Não foi possível simular o risco com os dados fornecidos.',
                error: error.message
            });
        }
    }
);

// @route   POST /api/confidence/calculate/:clientId
// @desc    Calcular nível de confiança de um cliente
// @access  Private (Manager/Owner/Agent)
router.post('/calculate/:clientId', protect, authorize('manager', 'owner', 'agent'), async (req, res) => {
    try {
        const { clientId } = req.params;

        const user = await User.findById(clientId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Cliente não encontrado' });
        }
        if (req.user.role !== 'super_admin' && user.institution?.toString() !== req.institutionId?.toString()) {
            return res.status(403).json({ success: false, message: 'Acesso negado a cliente de outra instituição' });
        }

        // Buscar histórico de créditos e parcelas do cliente (Installment referencia credit, não client)
        const credits = await Credit.find({ client: clientId });
        const creditIds = credits.map((c) => c._id);
        const installments = creditIds.length > 0
            ? await Installment.find({ credit: { $in: creditIds } })
            : [];

        // Calcular Confiança
        const confidenceResult = await calculateConfidence(user, credits, installments);
        const recommendation = getRiskRecommendation(confidenceResult);

        // Atualizar User
        user.riskProfile = {
            ...user.riskProfile,
            score: confidenceResult.score,
            confidenceLevel: confidenceResult.confidenceLevel,
            label: confidenceResult.label,
            lastCalculated: new Date(),
            metrics: confidenceResult.metrics
        };

        // Adicionar ao histórico
        user.riskProfile.history.push({
            score: confidenceResult.score,
            confidenceLevel: confidenceResult.confidenceLevel,
            date: new Date(),
            reason: req.body.reason || 'Manual Calculation'
        });

        await user.save();

        res.json({
            success: true,
            data: {
                score: confidenceResult.score,
                confidenceLevel: confidenceResult.confidenceLevel,
                label: confidenceResult.label,
                metrics: confidenceResult.metrics,
                recommendation
            }
        });

    } catch (error) {
        console.error('Erro ao calcular confiança:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// @route   GET /api/confidence/:clientId
// @desc    Obter nível de confiança e recomendação atual
// @access  Private (Manager/Owner/Agent)
router.get('/:clientId', protect, authorize('manager', 'owner', 'agent'), async (req, res) => {
    try {
        const user = await User.findById(req.params.clientId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Cliente não encontrado' });
        }
        if (req.user.role !== 'super_admin' && user.institution?.toString() !== req.institutionId?.toString()) {
            return res.status(403).json({ success: false, message: 'Acesso negado a cliente de outra instituição' });
        }

        let confidenceData;
        if (!user.riskProfile?.lastCalculated) {
            const credits = await Credit.find({ client: user._id });
            const creditIds = credits.map((c) => c._id);
            const installments = creditIds.length > 0
                ? await Installment.find({ credit: { $in: creditIds } })
                : [];
            const liveConfidence = await calculateConfidence(user, credits, installments);
            confidenceData = {
                ...liveConfidence,
                history: user.riskProfile?.history || []
            };
        } else {
            confidenceData = {
                score: user.riskProfile?.score ?? 500,
                confidenceLevel: user.riskProfile?.confidenceLevel ?? 3,
                label: user.riskProfile?.label || 'Moderado',
                metrics: user.riskProfile?.metrics || {},
                history: user.riskProfile?.history || []
            };
        }

        const recommendation = getRiskRecommendation(confidenceData);

        res.json({
            success: true,
            data: {
                ...confidenceData,
                recommendation
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

export default router;
