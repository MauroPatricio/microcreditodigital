import express from 'express';
import Promotion from '../models/Promotion.js';
import ClientBonus from '../models/ClientBonus.js';
import PromotionUsage from '../models/PromotionUsage.js';
import promotionService from '../services/promotionService.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature, requirePermission } from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';

const router = express.Router();

// =========================================================================
// ROTAS DO CLIENTE / MOBILE (Acessíveis a clientes autenticados)
// =========================================================================

// @route   GET /api/promotions/available
// @desc    Listar promoções ativas e visíveis para o cliente
// @access  Private (Client/Staff)
router.get('/available', protect, async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        if (!instId) {
            return res.status(400).json({ success: false, message: 'Instituição não identificada' });
        }

        const now = new Date();
        const query = {
            institution: instId,
            status: 'active',
            startDate: { $lte: now },
            endDate: { $gte: now },
            accessType: { $in: ['public', 'coupon_only'] }
        };

        const promotions = await Promotion.find(query)
            .populate('eligiblePackages', 'name badge minAmount maxAmount interestRate')
            .sort({ createdAt: -1 });

        // Filtrar elegibilidade básica para o cliente atual
        const evaluated = await Promise.all(promotions.map(async (promo) => {
            const eligibility = await promotionService.checkEligibility(promo, req.user);
            return {
                ...promo.toObject(),
                isEligible: eligibility.eligible,
                ineligibilityReason: eligibility.eligible ? null : eligibility.reason
            };
        }));

        res.json({
            success: true,
            data: {
                promotions: evaluated
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao listar promoções disponíveis', error: error.message });
    }
});

// @route   GET /api/promotions/my-bonuses
// @desc    Obter saldo e histórico de bónus do cliente logado
// @access  Private (Client)
router.get('/my-bonuses', protect, async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const bonuses = await ClientBonus.find({
            institution: instId,
            client: req.user._id
        }).populate('promotion', 'name bannerUrl type code').sort({ createdAt: -1 });

        const totalAvailableBalance = bonuses
            .filter(b => b.status === 'available')
            .reduce((sum, b) => sum + (b.balance || 0), 0);

        const totalEarned = bonuses
            .reduce((sum, b) => sum + (b.amount || 0), 0);

        const totalUsed = bonuses
            .filter(b => b.status === 'used')
            .reduce((sum, b) => sum + (b.amount || 0), 0);

        res.json({
            success: true,
            data: {
                summary: {
                    totalAvailableBalance,
                    totalEarned,
                    totalUsed,
                    activeBonusesCount: bonuses.filter(b => b.status === 'available').length
                },
                bonuses
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao consultar bónus', error: error.message });
    }
});

// @route   POST /api/promotions/validate-coupon
// @desc    Validar código de cupom promocional para simulação ou proposta
// @access  Private (Client/Staff)
router.post('/validate-coupon', protect, async (req, res) => {
    try {
        const { code, amount, packageId } = req.body;
        const instId = req.institutionId || req.institution?._id || req.institution;

        if (!code) {
            return res.status(400).json({ success: false, message: 'Código do cupom é obrigatório' });
        }

        const result = await promotionService.validateCoupon(code, req.user, amount, instId, packageId);
        res.json({
            success: result.valid,
            message: result.message,
            data: result.promotion || null
        });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
});

// =========================================================================
// ROTAS ADMINISTRATIVAS (Staff da Instituição)
// =========================================================================

// Proteger todas as rotas seguintes com feature 'marketing' e papéis de gestão
router.use(protect, requireFeature('marketing'));

// @route   GET /api/promotions/reports
// @desc    Relatórios e KPIs de campanhas promocionais
// @access  Private (Owner/Manager/Admin)
router.get('/reports', authorize('owner', 'admin', 'manager', 'supervisor', 'super_admin'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const reports = await promotionService.getCampaignReports(instId, req.query);
        res.json({
            success: true,
            data: reports
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao gerar relatórios de campanhas', error: error.message });
    }
});

// @route   GET /api/promotions/usages
// @desc    Histórico de utilização de promoções e cupons
// @access  Private (Owner/Manager/Admin)
router.get('/usages', authorize('owner', 'admin', 'manager', 'supervisor', 'super_admin'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const { promotionId, page = 1, limit = 20 } = req.query;

        const query = { institution: instId };
        if (promotionId) query.promotion = promotionId;

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const usages = await PromotionUsage.find(query)
            .populate('client', 'name email phone identityDocument')
            .populate('promotion', 'name code type')
            .populate('credit', 'loanNumber amount status')
            .sort({ usedAt: -1 })
            .limit(parseInt(limit))
            .skip(skip);

        const total = await PromotionUsage.countDocuments(query);

        res.json({
            success: true,
            data: {
                usages,
                pagination: {
                    total,
                    page: parseInt(page),
                    pages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao listar histórico de utilização', error: error.message });
    }
});

// @route   GET /api/promotions
// @desc    Listar promoções da instituição
// @access  Private (Staff)
router.get('/', authorize('owner', 'admin', 'manager', 'supervisor', 'super_admin'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const { status, type, search, page = 1, limit = 20 } = req.query;

        const query = { institution: instId };
        if (status) query.status = status;
        if (type) query.type = type;
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { code: { $regex: search, $options: 'i' } }
            ];
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const promotions = await Promotion.find(query)
            .populate('eligiblePackages', 'name badge')
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip(skip);

        const total = await Promotion.countDocuments(query);

        res.json({
            success: true,
            data: {
                promotions,
                pagination: {
                    total,
                    page: parseInt(page),
                    pages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao listar promoções', error: error.message });
    }
});

// @route   GET /api/promotions/:id
// @desc    Obter detalhes de uma promoção
// @access  Private (Staff)
router.get('/:id', authorize('owner', 'admin', 'manager', 'supervisor', 'super_admin'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const promotion = await Promotion.findOne({ _id: req.params.id, institution: instId })
            .populate('eligiblePackages')
            .populate('specificClients', 'name email phone');

        if (!promotion) {
            return res.status(404).json({ success: false, message: 'Promoção não encontrada' });
        }

        res.json({ success: true, data: { promotion } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao obter promoção', error: error.message });
    }
});

// @route   POST /api/promotions
// @desc    Criar nova campanha promocional
// @access  Private (Owner/Manager/Admin)
router.post('/', authorize('owner', 'admin', 'manager', 'super_admin'), auditAction('Promotion', 'create', 'medium'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const {
            name, description, bannerUrl, code, type,
            minAmount, maxAmount, promotionalInterestRate, interestDiscountPercentage,
            feeDiscountPercentage, bonusType, bonusValue,
            startDate, endDate, maxUsage, maxUsagePerClient,
            targetAudience, specificClients, eligiblePackages, accessType, status
        } = req.body;

        if (!name || !startDate || !endDate) {
            return res.status(400).json({ success: false, message: 'Nome, data de início e término são obrigatórios' });
        }

        // Se informou cupom, verificar duplicidade na mesma instituição
        if (code && code.trim()) {
            const existingCode = await Promotion.findOne({
                institution: instId,
                code: code.trim().toUpperCase()
            });
            if (existingCode) {
                return res.status(400).json({ success: false, message: `O código de cupom '${code.toUpperCase()}' já existe nesta instituição.` });
            }
        }

        const promotion = await Promotion.create({
            institution: instId,
            name,
            description,
            bannerUrl,
            code: code ? code.trim().toUpperCase() : undefined,
            type: type || 'hiring_bonus',
            minAmount: minAmount || 0,
            maxAmount: maxAmount || 0,
            promotionalInterestRate,
            interestDiscountPercentage,
            feeDiscountPercentage,
            bonusType: bonusType || 'none',
            bonusValue: bonusValue || 0,
            startDate: new Date(startDate),
            endDate: new Date(endDate),
            maxUsage: maxUsage || 0,
            maxUsagePerClient: maxUsagePerClient || 1,
            targetAudience: targetAudience || 'all',
            specificClients: specificClients || [],
            eligiblePackages: eligiblePackages || [],
            accessType: accessType || 'public',
            status: status || 'active',
            createdBy: req.user._id
        });

        res.status(201).json({
            success: true,
            message: 'Campanha promocional criada com sucesso',
            data: { promotion }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao criar promoção: ' + error.message });
    }
});

// @route   PUT /api/promotions/:id
// @desc    Actualizar promoção existente
// @access  Private (Owner/Manager/Admin)
router.put('/:id', authorize('owner', 'admin', 'manager', 'super_admin'), auditAction('Promotion', 'update', 'medium'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const promotion = await Promotion.findOne({ _id: req.params.id, institution: instId });

        if (!promotion) {
            return res.status(404).json({ success: false, message: 'Promoção não encontrada' });
        }

        if (req.body.code && req.body.code.trim().toUpperCase() !== promotion.code) {
            const existingCode = await Promotion.findOne({
                institution: instId,
                code: req.body.code.trim().toUpperCase(),
                _id: { $ne: promotion._id }
            });
            if (existingCode) {
                return res.status(400).json({ success: false, message: 'Já existe outra promoção com este código de cupom' });
            }
            promotion.code = req.body.code.trim().toUpperCase();
        }

        const fields = [
            'name', 'description', 'bannerUrl', 'type', 'minAmount', 'maxAmount',
            'promotionalInterestRate', 'interestDiscountPercentage', 'feeDiscountPercentage',
            'bonusType', 'bonusValue', 'startDate', 'endDate', 'maxUsage', 'maxUsagePerClient',
            'targetAudience', 'specificClients', 'eligiblePackages', 'accessType', 'status'
        ];

        fields.forEach(f => {
            if (req.body[f] !== undefined) promotion[f] = req.body[f];
        });

        await promotion.save();

        res.json({
            success: true,
            message: 'Promoção actualizada com sucesso',
            data: { promotion }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao actualizar promoção: ' + error.message });
    }
});

// @route   PUT /api/promotions/:id/status
// @desc    Alterar estado da promoção (draft, active, suspended, expired)
// @access  Private (Owner/Manager/Admin)
router.put('/:id/status', authorize('owner', 'admin', 'manager', 'super_admin'), auditAction('Promotion', 'change_status', 'medium'), async (req, res) => {
    try {
        const { status } = req.body;
        if (!['draft', 'scheduled', 'active', 'suspended', 'expired'].includes(status)) {
            return res.status(400).json({ success: false, message: 'Estado inválido' });
        }

        const instId = req.institutionId || req.institution?._id || req.institution;
        const promotion = await Promotion.findOneAndUpdate(
            { _id: req.params.id, institution: instId },
            { status },
            { new: true }
        );

        if (!promotion) {
            return res.status(404).json({ success: false, message: 'Promoção não encontrada' });
        }

        res.json({
            success: true,
            message: `Estado da promoção alterado para ${status}`,
            data: { promotion }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao alterar estado', error: error.message });
    }
});

// @route   DELETE /api/promotions/:id
// @desc    Eliminar promoção
// @access  Private (Owner/Admin)
router.delete('/:id', authorize('owner', 'admin', 'super_admin'), auditAction('Promotion', 'delete', 'high'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const promotion = await Promotion.findOneAndDelete({ _id: req.params.id, institution: instId });

        if (!promotion) {
            return res.status(404).json({ success: false, message: 'Promoção não encontrada' });
        }

        res.json({
            success: true,
            message: 'Promoção eliminada com sucesso'
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao eliminar promoção', error: error.message });
    }
});

export default router;
