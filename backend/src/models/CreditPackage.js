import mongoose from 'mongoose';

const creditPackageSchema = new mongoose.Schema({
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        required: [true, 'Instituição é obrigatória'],
        index: true
    },
    name: {
        type: String,
        required: [true, 'Nome do pacote de crédito é obrigatório'],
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
    badge: {
        type: String,
        trim: true,
        maxlength: 50,
        default: 'Destaque' // Ex: 'Iniciante', 'Empresarial', 'Taxa Zero 1º Mês'
    },
    minAmount: {
        type: Number,
        required: [true, 'Montante mínimo é obrigatório'],
        min: 100
    },
    maxAmount: {
        type: Number,
        required: [true, 'Montante máximo é obrigatório'],
        min: 100
    },
    interestRate: {
        type: Number,
        required: [true, 'Taxa de juro é obrigatória'],
        min: 0
    },
    minTerm: {
        type: Number,
        default: 1,
        min: 1
    },
    maxTerm: {
        type: Number,
        default: 12,
        min: 1
    },
    periodicity: {
        type: String,
        enum: ['daily', 'weekly', 'biweekly', 'monthly'],
        default: 'monthly'
    },
    amortizationType: {
        type: String,
        enum: ['price', 'sac', 'flat', 'simples'],
        default: 'price'
    },
    applicableFees: [{
        name: { type: String, required: true },
        amount: { type: Number, default: 0 },
        percentage: { type: Number, default: 0 }
    }],
    benefits: [{
        type: String,
        trim: true
    }],
    eligibleAudience: {
        type: String,
        default: 'Todos os clientes com perfil KYC regularizado'
    },
    requiredDocuments: [{
        type: String,
        trim: true
    }],
    status: {
        type: String,
        enum: ['active', 'inactive', 'archived'],
        default: 'active',
        index: true
    },
    startDate: {
        type: Date
    },
    endDate: {
        type: Date
    },
    displayOrder: {
        type: Number,
        default: 0
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, {
    timestamps: true
});

creditPackageSchema.index({ institution: 1, status: 1, displayOrder: 1 });

export default mongoose.model('CreditPackage', creditPackageSchema);
