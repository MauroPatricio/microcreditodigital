import express from 'express';
import CreditPackage from '../models/CreditPackage.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';

const router = express.Router();

// =========================================================================
// ROTA PÚBLICA / MOBILE (Clientes da Instituição)
// =========================================================================

// @route   GET /api/credit-packages/available
// @desc    Listar pacotes de crédito comerciais disponíveis para os clientes
// @access  Private (Client/Staff)
router.get('/available', protect, async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        if (!instId) {
            return res.status(400).json({ success: false, message: 'Instituição não identificada' });
        }

        const now = new Date();
        const packages = await CreditPackage.find({
            institution: instId,
            status: 'active',
            $or: [
                { startDate: null, endDate: null },
                { startDate: { $lte: now }, endDate: { $gte: now } }
            ]
        }).sort({ displayOrder: 1, createdAt: -1 });

        res.json({
            success: true,
            data: {
                packages
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao listar pacotes disponíveis', error: error.message });
    }
});

// =========================================================================
// ROTAS ADMINISTRATIVAS (Staff da Instituição)
// =========================================================================

router.use(protect, requireFeature('marketing'));

// @route   GET /api/credit-packages
// @desc    Listar pacotes de crédito da instituição
// @access  Private (Staff)
router.get('/', authorize('owner', 'admin', 'manager', 'supervisor', 'agent', 'super_admin'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const { status, search } = req.query;

        const query = { institution: instId };
        if (status) query.status = status;
        if (search) query.name = { $regex: search, $options: 'i' };

        const packages = await CreditPackage.find(query).sort({ displayOrder: 1, createdAt: -1 });

        res.json({
            success: true,
            data: {
                packages
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao listar pacotes', error: error.message });
    }
});

// @route   GET /api/credit-packages/:id
// @desc    Obter detalhes de um pacote
// @access  Private (Staff)
router.get('/:id', authorize('owner', 'admin', 'manager', 'supervisor', 'super_admin'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const pkg = await CreditPackage.findOne({ _id: req.params.id, institution: instId });

        if (!pkg) {
            return res.status(404).json({ success: false, message: 'Pacote não encontrado' });
        }

        res.json({ success: true, data: { package: pkg } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao obter pacote', error: error.message });
    }
});

// @route   POST /api/credit-packages
// @desc    Criar novo pacote de crédito comercial
// @access  Private (Owner/Manager/Admin)
router.post('/', authorize('owner', 'admin', 'manager', 'super_admin'), auditAction('CreditPackage', 'create', 'medium'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const {
            name, description, bannerUrl, badge, minAmount, maxAmount,
            interestRate, minTerm, maxTerm, periodicity, amortizationType,
            applicableFees, benefits, eligibleAudience, requiredDocuments,
            status, startDate, endDate, displayOrder
        } = req.body;

        if (!name || minAmount === undefined || maxAmount === undefined || interestRate === undefined) {
            return res.status(400).json({
                success: false,
                message: 'Nome, montante mínimo/máximo e taxa de juro são obrigatórios'
            });
        }

        if (Number(minAmount) > Number(maxAmount)) {
            return res.status(400).json({
                success: false,
                message: 'O montante mínimo não pode ser superior ao montante máximo'
            });
        }

        const pkg = await CreditPackage.create({
            institution: instId,
            name,
            description,
            bannerUrl,
            badge: badge || 'Destaque',
            minAmount: Number(minAmount),
            maxAmount: Number(maxAmount),
            interestRate: Number(interestRate),
            minTerm: Number(minTerm) || 1,
            maxTerm: Number(maxTerm) || 12,
            periodicity: periodicity || 'monthly',
            amortizationType: amortizationType || 'price',
            applicableFees: applicableFees || [],
            benefits: benefits || [],
            eligibleAudience: eligibleAudience || 'Todos os clientes',
            requiredDocuments: requiredDocuments || ['BI', 'Comprovativo de Residência'],
            status: status || 'active',
            startDate: startDate ? new Date(startDate) : null,
            endDate: endDate ? new Date(endDate) : null,
            displayOrder: Number(displayOrder) || 0,
            createdBy: req.user._id
        });

        res.status(201).json({
            success: true,
            message: 'Pacote de crédito comercial criado com sucesso',
            data: { package: pkg }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao criar pacote: ' + error.message });
    }
});

// @route   PUT /api/credit-packages/:id
// @desc    Actualizar pacote de crédito comercial
// @access  Private (Owner/Manager/Admin)
router.put('/:id', authorize('owner', 'admin', 'manager', 'super_admin'), auditAction('CreditPackage', 'update', 'medium'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const pkg = await CreditPackage.findOne({ _id: req.params.id, institution: instId });

        if (!pkg) {
            return res.status(404).json({ success: false, message: 'Pacote de crédito não encontrado' });
        }

        const fields = [
            'name', 'description', 'bannerUrl', 'badge', 'minAmount', 'maxAmount',
            'interestRate', 'minTerm', 'maxTerm', 'periodicity', 'amortizationType',
            'applicableFees', 'benefits', 'eligibleAudience', 'requiredDocuments',
            'status', 'startDate', 'endDate', 'displayOrder'
        ];

        fields.forEach(f => {
            if (req.body[f] !== undefined) pkg[f] = req.body[f];
        });

        await pkg.save();

        res.json({
            success: true,
            message: 'Pacote de crédito actualizado com sucesso',
            data: { package: pkg }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao actualizar pacote: ' + error.message });
    }
});

// @route   DELETE /api/credit-packages/:id
// @desc    Eliminar pacote de crédito
// @access  Private (Owner/Admin)
router.delete('/:id', authorize('owner', 'admin', 'super_admin'), auditAction('CreditPackage', 'delete', 'high'), async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.institution;
        const pkg = await CreditPackage.findOneAndDelete({ _id: req.params.id, institution: instId });

        if (!pkg) {
            return res.status(404).json({ success: false, message: 'Pacote não encontrado' });
        }

        res.json({
            success: true,
            message: 'Pacote de crédito eliminado com sucesso'
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao eliminar pacote', error: error.message });
    }
});

export default router;
