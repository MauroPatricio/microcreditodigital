import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Institution',
        default: null
    },
    type: {
        type: String,
        enum: [
            'payment_reminder',
            'payment_submitted',
            'payment_confirmed',
            'payment_rejected',
            'subscription_submitted',
            'subscription_approved',
            'subscription_rejected',
            'credit_requested',
            'credit_correction',
            'credit_approved',
            'credit_rejected',
            'credit_disbursed',
            'overdue_notice',
            'late_fee_applied',
            'document_update',
            'account_verified',
            'bonus_received',
            'funds_available',
            'general'
        ],
        required: true
    },
    title: {
        type: String,
        required: true
    },
    message: {
        type: String,
        required: true
    },
    isRead: {
        type: Boolean,
        default: false
    },
    readAt: {
        type: Date
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    channel: {
        type: String,
        enum: ['push', 'sms', 'email', 'in_app'],
        default: 'in_app'
    },
    sent: {
        type: Boolean,
        default: false
    },
    sentAt: {
        type: Date
    }
}, {
    timestamps: true
});

// Índices para busca rápida por usuário, leitura e instituição
notificationSchema.index({ user: 1, isRead: 1 });
notificationSchema.index({ institution: 1, createdAt: -1 });

notificationSchema.pre('save', function (next) {
    this.$locals = this.$locals || {};
    this.$locals.wasNew = this.isNew;
    next();
});

// Disparar Push Notification automaticamente apenas na criação (não ao marcar como lida)
notificationSchema.post('save', function (doc, next) {
    if (doc.$locals?.wasNew && !doc.$locals?.skipAutoPush) {
        (async () => {
            try {
                const { default: pushService } = await import('../services/pushNotification.js');
                const result = await pushService.sendToUser(doc.user, {
                    title: doc.title,
                    message: doc.message,
                    metadata: {
                        ...(doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {}),
                        notificationId: String(doc._id),
                        type: doc.type
                    }
                });

                if (result?.success) {
                    await mongoose.model('Notification').updateOne({ _id: doc._id }, { sent: true, sentAt: new Date() });
                }
            } catch (error) {
                console.error('Erro no hook post save de Notification:', error.message);
            }
        })();
    }
    next();
});

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
