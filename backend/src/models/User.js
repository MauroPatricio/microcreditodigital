import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Nome é obrigatório'],
        trim: true
    },
    email: {
        type: String,
        unique: true,
        sparse: true,
        lowercase: true,
        trim: true,
        match: [/^\S+@\S+\.\S+$/, 'Email inválido']
    },
    phone: {
        type: String,
        required: [true, 'Telefone é obrigatório'],
        unique: true,
        trim: true
    },
    password: {
        type: String,
        required: [true, 'Senha é obrigatória'],
        minlength: 6,
        select: false
    },
    role: {
        type: String,
        enum: ['client', 'agent', 'manager', 'owner', 'super_admin', 'admin', 'representative', 'supervisor', 'analyst', 'approver', 'financial', 'collector', 'support', 'auditor'],
        default: 'client'
    },
    customRole: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Role',
        default: null
    },
    approvalLimit: {
        type: Number,
        default: null // Se nulo, herdará o limite do perfil (Role)
    },
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        required: function () {
            return !['super_admin', 'owner', 'admin', 'client'].includes(this.role);
        }
    },
    activeInstitution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution'
    },
    identityDocument: {
        type: String,
        required: [true, 'Número do BI é obrigatório']
    },
    nuit: {
        type: String,
        trim: true
    },
    dateOfBirth: {
        type: Date,
        required: [true, 'Data de nascimento é obrigatória']
    },
    address: {
        street: String,
        city: String,
        province: String,
        country: { type: String, default: 'Moçambique' },
        coordinates: {
            lat: Number,
            lng: Number
        }
    },
    demographics: {
        gender: { type: String, enum: ['male', 'female', 'other'] },
        maritalStatus: { type: String, enum: ['single', 'married', 'divorced', 'widowed'] },
        dependents: { type: Number, default: 0 },
        educationLevel: { type: String, enum: ['none', 'primary', 'secondary', 'university', 'post_grad'] },
        residenceType: { type: String, enum: ['owned', 'rented', 'family', 'other'] },
        yearsInResidence: { type: Number, default: 0 }
    },
    professionalInfo: {
        employmentStatus: { type: String, enum: ['employed', 'self_employed', 'unemployed', 'retired', 'student', 'civil_servant', 'entrepreneur', 'merchant', 'farmer', 'service_provider', 'other'] },
        employerName: String,
        sector: { type: String, enum: ['public', 'private'] },
        department: String,
        contractType: String,
        monthlyIncome: Number,
        monthlyExpenses: Number,
        incomeSource: String, // Para outros rendimentos
        employmentDuration: String,
        position: String,
        workAddress: String,
        otherEmploymentStatus: String
    },
    guarantor: {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        name: String,
        relationship: String,
        phone: String,
        nuit: String,
        documentType: String,
        documentNumber: String,
        address: String,
        profession: String,
        monthlyIncome: Number,
        documents: [{ type: String }] // URLs para anexos (frente, verso BI)
    },
    collateralType: String,
    businessInfo: new mongoose.Schema({
        name: String,
        type: { type: String }, // Tipo de actividade
        location: String,
        yearsInOperation: Number,
        monthlyRevenue: Number,
        monthlyExpenses: Number,
        estimatedNetIncome: Number
    }, { _id: false }),
    references: [{
        name: String,
        relationship: String,
        phone: String,
        altPhone: String,
        address: String,
        profession: String,
        consentRecorded: { type: Boolean, default: false },
        consentDate: Date,
        consentMethod: String // ex: 'sms_reply', 'app_click', 'verbal'
    }],
    selfieUrl: String,
    onboardingStep: {
        type: Number,
        default: 1
    },
    onboardingStatus: {
        type: String,
        enum: ['incomplete', 'pending_verification', 'verified', 'rejected'],
        default: 'incomplete'
    },
    identityVerification: {
        status: {
            type: String,
            enum: ['pending', 'matched', 'mismatch'],
            default: 'pending'
        },
        mismatchReason: { type: String, default: null },
        verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        verifiedAt: { type: Date, default: null },
        identityDocId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
        identityBackDocId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
        selfieDocId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
        faceMatchScore: { type: Number, default: null },
        faceMatchDistance: { type: Number, default: null },
        faceMatchStatus: {
            type: String,
            enum: ['pending', 'matched', 'review', 'mismatch', 'no_face_id', 'no_face_selfie', 'error'],
            default: 'pending'
        },
        faceMatchMessage: { type: String, default: null },
        faceMatchCheckedAt: { type: Date, default: null }
    },
    riskProfile: {
        score: { type: Number, default: 500, min: 0, max: 1000 },
        confidenceLevel: { type: Number, default: 3, min: 1, max: 5 },
        label: {
            type: String,
            enum: ['Muito Arriscado', 'Arriscado', 'Moderado', 'Confiável', 'Muito Confiável'],
            default: 'Moderado'
        },
        metrics: {
            defaultRate: { type: Number, default: 0 }, // Taxa de Inadimplência %
            lateDaysAverage: { type: Number, default: 0 }, // Média de dias de atraso
            totalPaidVolume: { type: Number, default: 0 }, // Valor total histórico já liquidado
            loanFrequency: { type: Number, default: 0 }, // Total de créditos ativos/pagos
        },
        lastCalculated: { type: Date, default: Date.now },
        history: [{
            score: Number,
            confidenceLevel: Number,
            date: { type: Date, default: Date.now },
            reason: String
        }]
    },

    creditLimit: {
        current: { type: Number, default: 0 }, // 0 = default para newClientLimit da instituição
        tier: {
            type: String,
            enum: ['level_1', 'level_2', 'level_3'],
            default: 'level_1'
        },
        tierLabel: { type: String, default: 'Nível 1 — Novo Cliente' },
        lastEvaluatedAt: { type: Date, default: Date.now },
        nextEligibilityDate: { type: Date },
        proposedLimit: { type: Number, default: null },
        proposalStatus: {
            type: String,
            enum: ['none', 'proposed', 'approved', 'rejected'],
            default: 'none'
        },
        proposalRationale: { type: String, default: null },
        increaseSuspended: { type: Boolean, default: false },
        suspensionReason: { type: String, default: null },
        totalPaidCreditsCount: { type: Number, default: 0 },
        onTimePaymentRate: { type: Number, default: 100 },
        delinquencyHistoryCount: { type: Number, default: 0 },
        history: [{
            previousLimit: Number,
            newLimit: Number,
            tier: String,
            action: {
                type: String,
                enum: ['initial', 'auto_increase', 'manual_adjustment', 'proposal_approved', 'proposal_rejected', 'suspended', 're_evaluated']
            },
            changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
            changedByName: String,
            rationale: String,
            date: { type: Date, default: Date.now }
        }]
    },

    isVerified: {
        type: Boolean,
        default: false
    },
    isActive: {
        type: Boolean,
        default: true
    },
    inactivatedAt: {
        type: Date,
        default: null
    },
    inactivationReason: {
        type: String,
        default: null
    },
    isBlocked: {
        type: Boolean,
        default: false
    },
    documents: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Document'
    }],
    registeredBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    pushToken: {
        type: String,
        default: null
    },
    webPushSubscriptions: [{
        endpoint: { type: String, required: true },
        keys: {
            p256dh: { type: String, required: true },
            auth: { type: String, required: true }
        },
        userAgent: { type: String, default: '' },
        createdAt: { type: Date, default: Date.now }
    }],
    paymentNotificationEmail: {
        type: String,
        trim: true,
        lowercase: true,
        default: ''
    },
    receivePaymentEmails: {
        type: Boolean,
        default: true
    },
    publicEmployee: {
        isPublicEmployee: { type: Boolean, default: false },
        nuit: { type: String, trim: true, default: '' },
        organicCode: { type: String, trim: true, default: '' },
        organicDescription: { type: String, trim: true, default: '' },
        netSalary: { type: Number, default: 0 },
        lastVerifiedAt: { type: Date, default: null }
    },
    lastLogin: {
        type: Date
    },
    resetPasswordToken: {
        type: String,
        default: null,
        select: false
    },
    resetPasswordExpires: {
        type: Date,
        default: null
    },
    twoFactorSecret: {
        type: String,
        default: null,
        select: false
    },
    isTwoFactorEnabled: {
        type: Boolean,
        default: false
    },
    mustChangePassword: {
        type: Boolean,
        default: false
    },
    tokenVersion: {
        type: Number,
        default: 0
    },
    isPEP: {
        type: Boolean,
        default: false
    },
    termsAccepted: {
        type: Boolean,
        default: false
    },
    termsAcceptedAt: {
        type: Date,
        default: null
    },
    termsVersion: {
        type: String,
        default: null
    }
}, {
    timestamps: true
});

// Hash password antes de salvar
userSchema.pre('save', async function (next) {
    if (!this.isModified('password')) {
        return next();
    }

    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
});

// Método para comparar senha
userSchema.methods.comparePassword = async function (candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
};

// Método para retornar user sem dados sensíveis
userSchema.methods.toJSON = function () {
    const user = this.toObject();
    delete user.password;
    delete user.twoFactorSecret;
    delete user.resetPasswordToken;
    delete user.resetPasswordExpires;
    delete user.webPushSubscriptions;
    return user;
};

// Indexes para otimização de performance (email e phone já possuem unique: true no schema)
userSchema.index({ role: 1 });
userSchema.index({ institution: 1, role: 1 });
userSchema.index({ institution: 1, registeredBy: 1 });
userSchema.index({ identityDocument: 1, institution: 1 }, { unique: true, sparse: true });
userSchema.index({ nuit: 1, institution: 1 }, { sparse: true });
userSchema.index({ createdAt: -1 });

const User = mongoose.model('User', userSchema);

export default User;
