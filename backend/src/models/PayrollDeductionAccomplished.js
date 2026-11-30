import mongoose from 'mongoose';

const payrollDeductionAccomplishedSchema = new mongoose.Schema({
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        required: true,
        index: true
    },
    fixationRequest: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DiscountFixationRequest',
        default: null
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
    payment: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Payment',
        default: null
    },
    employeeNuit: {
        type: String,
        trim: true,
        default: ''
    },
    bankReference: {
        type: String,
        required: true,
        trim: true
    },
    referenceMonth: {
        type: Number,
        required: true,
        min: 1,
        max: 12
    },
    referenceYear: {
        type: Number,
        required: true,
        min: 2020
    },
    amount: {
        type: Number,
        required: true,
        min: 0.01
    },
    paymentSource: {
        type: String,
        default: 'ESISTAFE'
    },
    accomplishedType: {
        type: String,
        enum: ['CREDIT_INSTALLMENT', 'CAPITAL_SUBSCRIPTION', 'ADJUSTMENT'],
        default: 'CREDIT_INSTALLMENT'
    },
    reconciliationStatus: {
        type: String,
        enum: ['matched', 'unmatched', 'duplicate'],
        default: 'matched'
    },
    notes: {
        type: String,
        default: ''
    },
    importedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, {
    timestamps: true
});

payrollDeductionAccomplishedSchema.index(
    { institution: 1, bankReference: 1, referenceYear: 1, referenceMonth: 1 },
    { unique: true }
);
payrollDeductionAccomplishedSchema.index({ institution: 1, credit: 1, createdAt: -1 });

const PayrollDeductionAccomplished = mongoose.model('PayrollDeductionAccomplished', payrollDeductionAccomplishedSchema);

export default PayrollDeductionAccomplished;
