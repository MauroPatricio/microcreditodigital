import mongoose from 'mongoose';
import { calculateSimulation } from '../services/simulationService.js';

const creditSchema = new mongoose.Schema({
    client: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        required: true
    },
    loanNumber: {
        type: String,
        unique: true,
        sparse: true
    },
    agent: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    branchId: String,
    amount: {
        type: Number,
        required: [true, 'Valor do crédito é obrigatório'],
        min: [100, 'Valor mínimo de crédito é 100 MT']
    },
    approvedAmount: {
        type: Number,
        default: 0
    },
    interestRate: {
        type: Number,
        required: true,
        default: 15 // 15% ao ano
    },
    term: {
        type: Number,
        required: [true, 'Prazo é obrigatório'],
        min: 1,
        max: 365 // relaxado para suportar dias/semanas
    },
    periodicity: {
        type: String,
        enum: ['daily', 'weekly', 'biweekly', 'monthly'],
        default: 'monthly'
    },
    amortizationType: {
        type: String,
        enum: ['price', 'sac', 'declining_balance', 'simples', 'composto', 'flat', 'bullet'],
        default: 'price'
    },
    isPEP: {
        type: Boolean,
        default: false
    },
    interestType: {
        type: String,
        enum: ['simple', 'compound', 'flat'],
        default: 'simple'
    },
    totalInterest: {
        type: Number,
        default: 0
    },
    gracePeriod: {
        type: Number,
        default: 0
    },
    startDate: Date,
    firstDueDate: Date,
    endDate: Date,
    monthlyPayment: {
        type: Number,
        default: 0
    },
    totalPayable: {
        type: Number,
        default: 0
    },
    totalPaid: {
        type: Number,
        default: 0
    },
    delayPenalties: {
        type: Number,
        default: 0
    },
    fines: {
        type: Number,
        default: 0
    },
    arrearsInterest: {
        type: Number,
        default: 0
    },
    remainingBalance: {
        type: Number,
        default: 0
    },
    overdueDays: {
        type: Number,
        default: 0
    },
    lateFee: {
        type: Number,
        default: 0
    },
    penaltyFee: {
        type: Number,
        default: 0
    },
    promotion: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Promotion'
    },
    creditPackage: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CreditPackage'
    },
    couponCode: {
        type: String,
        uppercase: true,
        trim: true
    },
    promotionalBenefit: {
        type: { type: String },
        discountAmount: { type: Number, default: 0 },
        promotionalRate: { type: Number },
        bonusAwarded: { type: Number, default: 0 }
    },
    lastPaymentDate: Date,
    nextDueDate: Date,
    status: {
        type: String,
        enum: ['draft', 'submitted', 'pending', 'under_analysis', 'waiting_documents', 'awaiting_correction', 'recommended', 'approved', 'rejected', 'awaiting_disbursement', 'disbursed', 'active', 'paid', 'overdue', 'defaulted', 'restructured', 'cancelled', 'uncollectible'],
        default: 'pending'
    },
    makerChecker: {
        requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        analyzedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        disbursedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        requestedAt: Date,
        analyzedAt: Date,
        approvedAt: Date,
        disbursedAt: Date,
        status: { type: String, enum: ['pending', 'analyzed', 'approved', 'rejected', 'disbursed'], default: 'pending' }
    },
    riskProfile: {
        score: { type: Number, default: 500 },
        confidenceLevel: { type: Number, min: 1, max: 5 },
        label: { type: String },
        metrics: {
            defaultRate: Number,
            lateDaysAverage: Number,
            totalPaidVolume: Number,
            loanFrequency: Number
        },
        calculatedAt: Date
    },
    riskCategory: {
        type: String,
        enum: ['low', 'medium', 'high', 'baixo', 'médio', 'alto'],
        default: 'medium'
    },
    paymentPerformanceScore: {
        type: Number,
        default: 100
    },
    timesLate: {
        type: Number,
        default: 0
    },
    defaultFlag: {
        type: Boolean,
        default: false
    },
    revenueInterestGenerated: {
        type: Number,
        default: 0
    },
    provisionForLoss: {
        type: Number,
        default: 0
    },
    writeOffFlag: {
        type: Boolean,
        default: false
    },
    writeOffAmount: {
        type: Number,
        default: 0
    },
    accountingEntryId: String,
    repaymentChannel: {
        type: String,
        enum: ['standard', 'esistafe_payroll'],
        default: 'standard'
    },
    discountFixationRequested: {
        type: Boolean,
        default: false
    },
    lastSmsSent: Date,
    lastWhatsappSent: Date,
    communicationStatus: String,
    remindersSentCount: {
        type: Number,
        default: 0
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    modifiedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    modificationReason: String,
    auditLogId: String,
    collateral: [{
        type: { type: String, enum: ['vehicle', 'real_estate', 'guarantor', 'equipment', 'other'] },
        customType: String,
        description: String,
        value: Number,
        photos: [{ type: String }],
        documents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Document' }]
    }],
    purpose: {
        type: String,
        required: [true, 'Finalidade do crédito é obrigatória']
    },
    installments: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Installment'
    }],
    requestedAt: {
        type: Date,
        default: Date.now
    },
    analyzedAt: Date,
    analyzedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: {
        type: Date
    },
    approvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    rejectedAt: {
        type: Date
    },
    rejectedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    rejectionReason: {
        type: String
    },
    disbursedAt: {
        type: Date
    },
    disbursementMethod: {
        type: String,
        enum: ['mpesa', 'emola', 'mkesh', 'visa', 'bank_transfer', 'cheque', 'cash']
    },
    disbursementAccount: {
        type: String,
        trim: true
    },
    bankDetails: {
        bankName: String,
        accountNumber: String,
        accountHolder: String
    },
    mpesaDisbursement: {
        transactionId: String,
        conversationId: String,
        reference: String,
        phoneNumber: String,
        responseCode: String,
        responseDescription: String,
        executedAt: Date
    },
    disbursementProof: {
        fileUrl: String,
        fileName: String,
        mimeType: String,
        reference: String,
        notes: String,
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        uploadedAt: Date
    },
    contractStatus: {
        type: String,
        enum: ['draft', 'pending_signature', 'pending_review', 'signed', 'rejected'],
        default: 'draft'
    },
    signedContractUrl: String,
    manualContractUpload: {
        fileUrl: String,
        fileName: String,
        mimeType: String,
        uploadedAt: Date,
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reviewedAt: Date,
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'] },
        rejectionReason: String
    },
    signatureData: {
        timestamp: Date,
        ipAddress: String,
        userAgent: String,
        method: { type: String, enum: ['otp', 'manuscript', 'digital_confirmation', 'agent_canvas', 'manual_upload'] }
    },
    notes: {
        type: String
    },
    currentStage: {
        type: String,
        default: 'submission'
    },
    correctionRequest: {
        reason: String,
        deadline: Date,
        requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        requestedAt: Date,
        resolvedAt: Date,
        resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        previousStatus: String
    },
    workflowHistory: [{
        stage: String,
        action: String,
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        comment: String,
        reason: String,
        deadline: Date,
        changes: [{
            field: String,
            fieldLabel: String,
            oldValue: mongoose.Schema.Types.Mixed,
            newValue: mongoose.Schema.Types.Mixed
        }],
        evidenceUrl: String,
        evidenceName: String,
        financialConditionsChanged: { type: Boolean, default: false },
        clientConfirmed: { type: Boolean, default: false },
        clientConfirmationNote: String,
        timestamp: { type: Date, default: Date.now }
    }]
}, {
    timestamps: true
});

// Middleware para gerar loanNumber sequencial/único
creditSchema.pre('save', async function (next) {
    if (this.isNew || !this.loanNumber) {
        const date = new Date();
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');

        // Contar quantos empréstimos existem no mês atual globalmente
        const count = await this.constructor.countDocuments({
            createdAt: {
                $gte: new Date(year, date.getMonth(), 1),
                $lt: new Date(year, date.getMonth() + 1, 1)
            }
        });

        const sequence = String(count + 1).padStart(4, '0');
        const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
        this.loanNumber = `LOAN-${year}${month}-${sequence}-${randomStr}`;
    }
    next();
});

// Calcular total a pagar antes de salvar
creditSchema.pre('save', function (next) {
    if (this.isModified('approvedAmount') || this.isModified('interestRate') || this.isModified('term') || this.isModified('amount') || this.isModified('periodicity') || this.isModified('amortizationType')) {
        const baseAmount = this.approvedAmount || this.amount;
        const numberOfPayments = this.term;

        if (baseAmount > 0 && numberOfPayments > 0) {
            // Utiliza o serviço de simulação para garantir que a BD, o PDF e a UI usam a mesma matemática exata
            const simulation = calculateSimulation(
                baseAmount,
                this.term,
                (this.interestRate !== undefined && this.interestRate !== null) ? this.interestRate : 15,
                this.periodicity || 'monthly',
                this.startDate || new Date(),
                this.amortizationType || 'price'
            );

            this.monthlyPayment = simulation.summary.paymentAmount; // Para referências simples (Primeira Parcela no SAC)
            this.totalPayable = simulation.summary.totalPayable;
            if (simulation.summary.totalInterest !== undefined) {
                this.totalInterest = simulation.summary.totalInterest;
            }
            if (!this.isModified('remainingBalance')) {
                this.remainingBalance = Math.max(0, Math.round(((this.totalPayable || 0) - (this.totalPaid || 0)) * 100) / 100);
            }
            if (!this.isModified('endDate')) {
                this.endDate = simulation.summary.endDate;
            }
        }
    }
    next();
});

// Indexes para otimização de performance e isolamento multi-tenant
creditSchema.index({ client: 1 });
creditSchema.index({ institution: 1, status: 1 });
creditSchema.index({ institution: 1, client: 1 });
creditSchema.index({ institution: 1, createdAt: -1 });
creditSchema.index({ status: 1 });
creditSchema.index({ currentStage: 1 });
creditSchema.index({ requestedAt: -1 });
creditSchema.index({ approvedAt: -1 });
creditSchema.index({ client: 1, status: 1 });
creditSchema.index({ status: 1, requestedAt: -1 });

const Credit = mongoose.model('Credit', creditSchema);

export default Credit;
