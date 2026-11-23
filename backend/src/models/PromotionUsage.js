import mongoose from 'mongoose';

const promotionUsageSchema = new mongoose.Schema({
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        required: true,
        index: true
    },
    promotion: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Promotion',
        required: true,
        index: true
    },
    client: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    credit: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Credit'
    },
    code: {
        type: String,
        uppercase: true,
        trim: true
    },
    benefitApplied: {
        type: { type: String },
        discountAmount: { type: Number, default: 0 },
        promotionalRate: { type: Number },
        bonusAwarded: { type: Number, default: 0 }
    },
    usedAt: {
        type: Date,
        default: Date.now,
        index: true
    }
}, {
    timestamps: true
});

promotionUsageSchema.index({ institution: 1, promotion: 1, client: 1, credit: 1 }, { unique: true });

export default mongoose.model('PromotionUsage', promotionUsageSchema);
