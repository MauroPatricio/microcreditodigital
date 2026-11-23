import mongoose from 'mongoose';

const promotionSchema = new mongoose.Schema({
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        required: [true, 'Instituição é obrigatória'],
        index: true
    },
    name: {
        type: String,
        required: [true, 'Nome da promoção é obrigatório'],
        trim: true,
        maxlength: 120
    },
    description: {
        type: String,
        trim: true,
        maxlength: 1000
    },
    bannerUrl: {
        type: String,
        trim: true
    },
    code: {
        type: String,
        uppercase: true,
        trim: true,
        sparse: true
    },
    type: {
        type: String,
        enum: [
            'hiring_bonus',       // Bónus de contratação
            'interest_discount',   // Desconto na taxa de juros
            'fee_discount',        // Desconto nas comissões
            'loyalty_bonus',       // Bónus por fidelização (clientes recorrentes)
            'referral_bonus',      // Promoção por indicação
            'coupon'               // Cupom promocional geral
        ],
        required: [true, 'Tipo de promoção é obrigatório'],
        default: 'hiring_bonus'
    },
    // Condições de Elegibilidade por Montante
    minAmount: {
        type: Number,
        default: 0,
        min: 0
    },
    maxAmount: {
        type: Number,
        default: 0 // 0 = sem limite superior
    },
    // Benefício 1: Juros
    promotionalInterestRate: {
        type: Number, // Ex: taxa fixa de 5% em vez da normal
        min: 0
    },
    interestDiscountPercentage: {
        type: Number, // Ex: 20% de desconto sobre a taxa de juros
        min: 0,
        max: 100
    },
    // Benefício 2: Comissões
    feeDiscountPercentage: {
        type: Number, // Ex: 100% isenção de comissão de abertura
        min: 0,
        max: 100
    },
    // Benefício 3: Bónus Financeiro / Crédito Promocional
    bonusType: {
        type: String,
        enum: ['fixed', 'percentage', 'none'],
        default: 'none'
    },
    bonusValue: {
        type: Number,
        default: 0,
        min: 0
    },
    // Validade Temporal
    startDate: {
        type: Date,
        required: [true, 'Data de início é obrigatória']
    },
    endDate: {
        type: Date,
        required: [true, 'Data de término é obrigatória']
    },
    // Limites de Utilização
    maxUsage: {
        type: Number,
        default: 0 // 0 = ilimitado
    },
    currentUsage: {
        type: Number,
        default: 0
    },
    maxUsagePerClient: {
        type: Number,
        default: 1
    },
    // Segmentação & Público Alvo
    targetAudience: {
        type: String,
        enum: ['all', 'new_clients', 'recurrent_clients', 'specific_clients'],
        default: 'all'
    },
    specificClients: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    eligiblePackages: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CreditPackage'
    }],
    accessType: {
        type: String,
        enum: ['public', 'coupon_only', 'exclusive'],
        default: 'public'
    },
    status: {
        type: String,
        enum: ['draft', 'scheduled', 'active', 'suspended', 'expired'],
        default: 'active',
        index: true
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, {
    timestamps: true
});

// Índice composto para busca rápida de promoções ativas e verificação de cupom único por instituição
promotionSchema.index({ institution: 1, status: 1, startDate: 1, endDate: 1 });
promotionSchema.index({ institution: 1, code: 1 }, { unique: true, sparse: true });

// Virtual para verificar se está temporalmente ativa
promotionSchema.virtual('isCurrentlyActive').get(function() {
    const now = new Date();
    return this.status === 'active' && this.startDate <= now && this.endDate >= now;
});

export default mongoose.model('Promotion', promotionSchema);
