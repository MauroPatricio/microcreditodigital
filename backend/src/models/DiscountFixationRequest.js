import mongoose from 'mongoose';

const discountFixationRequestSchema = new mongoose.Schema({
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        required: true,
        index: true
    },
    credit: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Credit',
        default: null
    },
    client: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    parentRequest: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DiscountFixationRequest',
        default: null
    },
    employeeNuit: {
        type: String,
        trim: true,
        default: ''
    },
    employeeName: {
        type: String,
        trim: true,
        default: ''
    },
    employeeToken: {
        type: String,
        trim: true,
        default: ''
    },
    organicCode: {
        type: String,
        trim: true,
        default: ''
    },
    organicDescription: {
        type: String,
        trim: true,
        default: ''
    },
    transactionCode: {
        type: String,
        trim: true,
        default: '001'
    },
    businessCode: {
        type: String,
        trim: true,
        default: ''
    },
    bankReference: {
        type: String,
        required: true,
        trim: true
    },
    deductionCode: {
        type: String,
        trim: true,
        default: () => String(process.env.ESISTAFE_DEDUCTION_CODE || process.env.ESISTAFE_DEFAULT_DEDUCTION_CODE || '527').trim()
    },
    discountValue: {
        type: Number,
        required: true,
        min: 0.01
    },
    startDate: {
        type: String,
        required: true,
        trim: true // MMYYYY
    },
    endDate: {
        type: String,
        required: true,
        trim: true // MMYYYY
    },
    operatingType: {
        type: String,
        enum: ['C', 'U', 'D'],
        required: true,
        default: 'C'
    },
    statusCode: {
        type: String,
        default: ''
    },
    fixationStatus: {
        type: String,
        default: null // null = Pendente, '100' = Desconto Fixado com Sucesso, outro = Erro
    },
    reason: {
        type: String,
        default: null,
        maxlength: 500
    },
    remarks: {
        type: String,
        default: 'Criação do pedido de fixação'
    },
    reprocessed: {
        type: Boolean,
        default: false
    },
    recordStatus: {
        type: String,
        enum: ['ACTIVE', 'INACTIVE'],
        default: 'ACTIVE',
        index: true
    },
    requestType: {
        type: String,
        enum: ['CREDIT', 'CAPITAL', 'TOKEN'],
        default: 'CREDIT'
    },
    gatewayMode: {
        type: String,
        enum: ['production', 'sandbox'],
        default: 'production'
    },
    lastSyncedAt: {
        type: Date,
        default: null
    },
    rawRequestPayload: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    rawResponsePayload: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    }
}, {
    timestamps: true
});

discountFixationRequestSchema.index({ institution: 1, bankReference: 1, createdAt: -1 });
discountFixationRequestSchema.index({ institution: 1, businessCode: 1 });
discountFixationRequestSchema.index({ institution: 1, fixationStatus: 1, createdAt: -1 });
discountFixationRequestSchema.index({ institution: 1, credit: 1 });

const DiscountFixationRequest = mongoose.model('DiscountFixationRequest', discountFixationRequestSchema);

export default DiscountFixationRequest;
