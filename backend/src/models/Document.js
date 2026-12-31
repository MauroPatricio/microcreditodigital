import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema({
    client: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution'
    },
    type: {
        type: String,
        enum: ['identity_card', 'identity_back', 'proof_of_address', 'contract', 'income_proof', 'nuit', 'residence_proof', 'selfie', 'bank_statement', 'other'],
        required: true
    },
    credit: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Credit'
    },
    fileUrl: {
        type: String,
        required: true
    },
    fileName: {
        type: String,
        required: true
    },
    fileType: {
        type: String,
        required: true
    },
    fileSize: {
        type: Number
    },
    isVerified: {
        type: Boolean,
        default: false
    },
    verifiedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    verifiedAt: {
        type: Date
    },
    rejectionReason: {
        type: String
    },
    notes: {
        type: String
    },
    reviewStatus: {
        type: String,
        enum: ['pending', 'approved', 'rejected', 'needs_review'],
        default: 'pending'
    },
    systemProblem: {
        type: String,
        default: null
    },
    clientMessage: {
        type: String,
        default: null
    },
    ocrSnapshot: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    intelligentAnalysis: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    auditHistory: [{
        action: String,
        status: String,
        reason: String,
        systemProblem: String,
        notes: String,
        clientMessage: String,
        ocrSummary: mongoose.Schema.Types.Mixed,
        analysisSummary: mongoose.Schema.Types.Mixed,
        adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        adminName: String,
        createdAt: { type: Date, default: Date.now }
    }],
    version: {
        type: Number,
        default: 0
    },
    // Análise automática do extrato bancário / mapa de movimentos (3 Meses)
    statementAnalysis: {
        analyzed: { type: Boolean, default: false },
        analyzedAt: { type: Date },
        monthsAnalyzed: { type: Number, default: 3 },
        totalInflows: { type: Number, default: 0 },
        totalOutflows: { type: Number, default: 0 },
        netCashFlow: { type: Number, default: 0 },
        averageMonthlyIncome: { type: Number, default: 0 },
        estimatedReceptionPeriod: { type: String },
        typicalReceptionDays: [{ type: Number }],
        suggestedPaymentDay: { type: Number },
        requestedAmount: { type: Number },
        requestedTerm: { type: Number },
        termInMonths: { type: Number },
        estimatedMonthlyInstallment: { type: Number },
        debtToIncomeRatio: { type: Number },
        prudentialLimit: { type: Number, default: 30 },
        isEligible: { type: Boolean },
        riskLevel: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'] },
        maxRecommendedInstallment: { type: Number },
        maxRecommendedLoanAmount: { type: Number },
        recommendationMessage: { type: String },
        monthlyBreakdown: [{
            month: String,
            inflows: Number,
            outflows: Number,
            net: Number
        }],
        transactionCount: { type: Number }
    }
}, {
    timestamps: true
});

documentSchema.index({ institution: 1, client: 1, type: 1 });
documentSchema.index({ institution: 1, isVerified: 1, createdAt: -1 });

const Document = mongoose.model('Document', documentSchema);

export default Document;
