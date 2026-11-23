import mongoose from 'mongoose';

const clientBonusSchema = new mongoose.Schema({
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        required: [true, 'Instituição é obrigatória'],
        index: true
    },
    client: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'Cliente é obrigatório'],
        index: true
    },
    promotion: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Promotion',
        required: [true, 'Promoção de origem é obrigatória']
    },
    credit: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Credit'
    },
    bonusType: {
        type: String,
        enum: [
            'promotional_credit', // Crédito promocional aplicável em amortizações
            'benefit_balance',     // Saldo de benefícios exclusivo no app
            'interest_discount',   // Desconto em juros futuros
            'fee_discount',        // Isenção/Desconto de taxas
            'other'
        ],
        default: 'benefit_balance'
    },
    amount: {
        type: Number,
        required: true,
        min: 0
    },
    balance: {
        type: Number,
        required: true,
        min: 0
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'available', 'used', 'expired', 'cancelled'],
        default: 'available',
        index: true
    },
    originPromotionName: {
        type: String,
        trim: true
    },
    attributedAt: {
        type: Date,
        default: Date.now
    },
    expiresAt: {
        type: Date
    },
    usageHistory: [{
        action: { type: String, enum: ['received', 'applied_installment', 'used_loan', 'expired', 'cancelled'], default: 'received' },
        amount: { type: Number, required: true },
        credit: { type: mongoose.Schema.Types.ObjectId, ref: 'Credit' },
        date: { type: Date, default: Date.now },
        notes: { type: String }
    }]
}, {
    timestamps: true
});

clientBonusSchema.index({ institution: 1, client: 1, status: 1 });

export default mongoose.model('ClientBonus', clientBonusSchema);
