import express from 'express';
import jwt from 'jsonwebtoken';
import Notification from '../models/Notification.js';
import Payment from '../models/Payment.js';
import Document from '../models/Document.js';
import Credit from '../models/Credit.js';
import SubscriptionRequest from '../models/SubscriptionRequest.js';
import User from '../models/User.js';
import Institution from '../models/Institution.js';
import AuditLog from '../models/AuditLog.js';
import emailService from '../services/emailService.js';
import webPushService from '../services/webPushService.js';
import pushNotificationService from '../services/pushNotification.js';
import cashflowService from '../services/cashflowService.js';
import { registerSseClient } from '../services/realtimeEvents.js';
import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

// @route   GET /api/notifications/stream
// @desc    Canal SSE de atualizações em tempo real para o painel administrativo
// @access  Private (via query token ou header Bearer)
router.get('/stream', async (req, res) => {
    try {
        let token = req.query?.token;
        if (!token && req.headers.authorization?.startsWith('Bearer ')) {
            token = req.headers.authorization.split(' ')[1];
        }
        if (!token) {
            return res.status(401).json({ success: false, message: 'Token não fornecido' });
        }
        const decoded = jwt.verify(String(token), process.env.JWT_SECRET);
        const user = await User.findById(decoded.id).select('_id role institution activeInstitution isBlocked isActive tokenVersion');
        if (!user || user.isBlocked || user.isActive === false) {
            return res.status(401).json({ success: false, message: 'Acesso não autorizado' });
        }
        if (decoded.tv !== undefined && (user.tokenVersion || 0) !== decoded.tv) {
            return res.status(401).json({ success: false, message: 'Sessão expirada' });
        }
        registerSseClient({ req, res, user });
    } catch {
        return res.status(401).json({ success: false, message: 'Token inválido ou expirado' });
    }
});

// @route   GET /api/notifications/email-preferences
// @desc    Obter preferência de email do utilizador autenticado para receber alertas de pagamentos
// @access  Private
router.get('/email-preferences', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('email paymentNotificationEmail receivePaymentEmails name role');
        res.json({
            success: true,
            data: {
                email: user?.email || req.user.email || '',
                paymentNotificationEmail: user?.paymentNotificationEmail || '',
                receivePaymentEmails: user ? user.receivePaymentEmails !== false : true,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao obter preferências de email', error: error.message });
    }
});

// @route   PUT /api/notifications/email-preferences
// @desc    Utilizador configura email para recepção de notificações e alertas de pagamentos
// @access  Private
router.put('/email-preferences', protect, async (req, res) => {
    try {
        const { paymentNotificationEmail, receivePaymentEmails } = req.body;
        const cleanEmail = paymentNotificationEmail !== undefined ? String(paymentNotificationEmail).trim().toLowerCase() : undefined;

        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Email inválido. Informe um endereço de email válido.',
            });
        }

        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Utilizador não encontrado' });
        }

        if (cleanEmail !== undefined) user.paymentNotificationEmail = cleanEmail;
        if (receivePaymentEmails !== undefined) user.receivePaymentEmails = Boolean(receivePaymentEmails);
        await user.save();

        res.json({
            success: true,
            message: 'Preferências de email de pagamentos guardadas com sucesso!',
            data: {
                email: user.email,
                paymentNotificationEmail: user.paymentNotificationEmail || '',
                receivePaymentEmails: user.receivePaymentEmails !== false,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao guardar preferências de email', error: error.message });
    }
});

// @route   POST /api/notifications/email-preferences/test
// @desc    Enviar email de teste para o endereço configurado pelo utilizador
// @access  Private
router.post('/email-preferences/test', protect, async (req, res) => {
    try {
        const target = String(req.body?.email || req.user.paymentNotificationEmail || req.user.email || '').trim();
        if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
            return res.status(400).json({
                success: false,
                message: 'Configure primeiro um endereço de email válido.',
            });
        }

        const instId = req.institutionId || req.institution?._id || null;
        const result = await emailService.sendEmail(
            [target],
            'Teste de Recepção de Pagamentos — Microcrédito Digital',
            `<h2>Alerta de Pagamentos Activo</h2><p>Olá <strong>${req.user.name}</strong>, este email confirma que passará a receber notificações e alertas de pagamentos neste endereço (${target}).</p>`,
            { institutionId: instId }
        );

        if (!result.success) {
            return res.status(400).json({ success: false, message: `Falha ao enviar email: ${result.error}` });
        }

        res.json({
            success: true,
            message: `Email de teste enviado para ${target}!`,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/notifications/badges
// @desc    Contagem em tempo real de notificações, cobranças pendentes e subscrições pendentes
// @access  Private
router.get('/badges', protect, async (req, res) => {
    try {
        const unreadNotifications = await Notification.countDocuments({
            user: req.user._id,
            isRead: false,
        });

        let pendingPayments = 0;
        let pendingClients = 0;
        let pendingDocuments = 0;
        let pendingLoans = 0;
        const instId = req.institutionId || req.institution?._id || req.user?.activeInstitution?._id || req.user?.institution?._id;
        if (instId) {
            const [clientsCnt, docsCnt, loansCnt, paymentsCnt] = await Promise.all([
                User.countDocuments({
                    institution: instId,
                    role: 'client',
                    isVerified: false,
                    isActive: { $ne: false },
                }),
                Document.countDocuments({
                    institution: instId,
                    isVerified: false,
                    $or: [
                        { rejectionReason: { $exists: false } },
                        { rejectionReason: null },
                        { rejectionReason: '' },
                    ],
                }),
                Credit.countDocuments({
                    institution: instId,
                    status: { $in: ['pending', 'submitted', 'under_analysis', 'under_review', 'waiting_documents', 'awaiting_correction', 'recommended'] },
                }),
                (['owner', 'admin', 'manager', 'financial', 'collector', 'super_admin'].includes(req.user.role))
                    ? Payment.countDocuments({ institution: instId, status: 'pending' })
                    : Promise.resolve(0),
            ]);
            pendingClients = clientsCnt;
            pendingDocuments = docsCnt;
            pendingLoans = loansCnt;
            pendingPayments = paymentsCnt;
        }

        let pendingSubscriptions = 0;
        if (req.user.role === 'super_admin') {
            pendingSubscriptions = await SubscriptionRequest.countDocuments({ status: 'pending' });
        }

        res.json({
            success: true,
            data: {
                unreadNotifications,
                pendingClients,
                pendingDocuments,
                pendingLoans,
                pendingPayments,
                pendingSubscriptions,
            },
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao obter contagens de notificações',
            error: error.message,
        });
    }
});

// @route   GET /api/notifications/vapid-public-key
// @desc    Obter chave pública VAPID para subscrição Web Push no PWA
// @access  Public
router.get('/vapid-public-key', (req, res) => {
    try {
        const publicKey = webPushService.getVapidPublicKey();
        res.json({ success: true, data: { publicKey } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao obter chave VAPID', error: error.message });
    }
});

// @route   POST /api/notifications/web-subscribe
// @desc    Guardar subscrição Web Push do utilizador autenticado
// @access  Private
router.post('/web-subscribe', protect, async (req, res) => {
    try {
        const { subscription, userAgent } = req.body || {};
        if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
            return res.status(400).json({
                success: false,
                message: 'Subscrição Web Push inválida (endpoint e keys obrigatórios).',
            });
        }

        const entry = {
            endpoint: String(subscription.endpoint),
            keys: {
                p256dh: String(subscription.keys.p256dh),
                auth: String(subscription.keys.auth),
            },
            userAgent: String(userAgent || req.headers['user-agent'] || '').slice(0, 300),
            createdAt: new Date(),
        };

        await User.updateOne(
            { _id: req.user._id },
            { $pull: { webPushSubscriptions: { endpoint: entry.endpoint } } }
        );
        await User.updateOne(
            { _id: req.user._id },
            {
                $push: {
                    webPushSubscriptions: {
                        $each: [entry],
                        $slice: -10,
                    },
                },
            }
        );

        res.json({
            success: true,
            message: 'Notificações Web ativadas com sucesso.',
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao registar subscrição Web Push', error: error.message });
    }
});

// @route   POST /api/notifications/web-unsubscribe
// @desc    Remover subscrição Web Push do utilizador autenticado
// @access  Private
router.post('/web-unsubscribe', protect, async (req, res) => {
    try {
        const endpoint = req.body?.endpoint || req.body?.subscription?.endpoint;
        if (!endpoint) {
            return res.status(400).json({ success: false, message: 'Endpoint de subscrição obrigatório.' });
        }

        await User.updateOne(
            { _id: req.user._id },
            { $pull: { webPushSubscriptions: { endpoint: String(endpoint) } } }
        );

        res.json({ success: true, message: 'Subscrição Web Push removida.' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao remover subscrição Web Push', error: error.message });
    }
});

// @route   GET /api/notifications
// @desc    Listar notificações do usuário
// @access  Private
router.get('/', protect, async (req, res) => {
    try {
        const { isRead, page = 1, limit = 20 } = req.query;

        let query = { user: req.user._id };

        if (isRead !== undefined) {
            query.isRead = isRead === 'true';
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const notifications = await Notification.find(query)
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip(skip);

        const total = await Notification.countDocuments(query);
        const unreadCount = await Notification.countDocuments({ user: req.user._id, isRead: false });

        res.json({
            success: true,
            data: {
                notifications,
                unreadCount,
                pagination: {
                    total,
                    page: parseInt(page),
                    pages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar notificações',
            error: error.message
        });
    }
});

// @route   POST /api/notifications/test
// @desc    Enviar notificação de teste (In-App + Push Nativo/Web Push) ao utilizador autenticado com diagnósticos
// @access  Private
router.post('/test', protect, async (req, res) => {
    try {
        const instId = req.institutionId || req.institution?._id || req.user?.activeInstitution?._id || req.user?.institution?._id || req.user?.institution || null;
        const notification = new Notification({
            user: req.user._id,
            institution: instId,
            type: 'general',
            title: 'Notificação de Teste',
            message: 'As notificações da aplicação TaquiMola estão activas e a funcionar correctamente.',
            metadata: { source: 'test' }
        });
        notification.$locals = { skipAutoPush: true };
        await notification.save();

        const user = await User.findById(req.user._id).select('pushToken webPushSubscriptions');
        const delivery = await pushNotificationService.sendToUser(req.user._id, {
            title: notification.title,
            message: notification.message,
            metadata: {
                ...(notification.metadata && typeof notification.metadata === 'object' ? notification.metadata : {}),
                notificationId: String(notification._id),
                type: notification.type
            }
        });

        if (delivery?.success) {
            const sentAt = new Date();
            await Notification.updateOne({ _id: notification._id }, { sent: true, sentAt });
            notification.sent = true;
            notification.sentAt = sentAt;
        }

        res.json({
            success: true,
            message: 'Notificação de teste enviada com sucesso.',
            data: {
                notification,
                diagnostics: {
                    firebaseInitialized: pushNotificationService.initialized,
                    vapidConfigured: Boolean(webPushService.getVapidPublicKey()),
                    hasPushToken: Boolean(user?.pushToken),
                    isExpoToken: Boolean(user?.pushToken && String(user.pushToken).startsWith('ExponentPushToken')),
                    webPushSubscriptionsCount: Array.isArray(user?.webPushSubscriptions) ? user.webPushSubscriptions.length : 0,
                    delivery
                }
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao enviar notificação de teste',
            error: error.message
        });
    }
});

// @route   PUT /api/notifications/:id/read
// @desc    Marcar notificação como lida
// @access  Private
router.put('/:id/read', protect, async (req, res) => {
    try {
        const notification = await Notification.findOne({
            _id: req.params.id,
            user: req.user._id
        });

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: 'Notificação não encontrada'
            });
        }

        notification.isRead = true;
        notification.readAt = new Date();
        await notification.save();

        res.json({
            success: true,
            data: {
                notification
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao atualizar notificação',
            error: error.message
        });
    }
});

// @route   PUT /api/notifications/mark-all-read
// @desc    Marcar todas como lidas
// @access  Private
router.put('/mark-all-read', protect, async (req, res) => {
    try {
        await Notification.updateMany(
            { user: req.user._id, isRead: false },
            { isRead: true, readAt: new Date() }
        );

        res.json({
            success: true,
            message: 'Todas as notificações marcadas como lidas'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao atualizar notificações',
            error: error.message
        });
    }
});

// @route   POST /api/notifications/notify-funds-available
// @desc    Notificar clientes da instituição que há saldo disponível para novos créditos
// @access  Private (Owner, Admin, Manager, Financial, Supervisor, Super Admin)
router.post(
    '/notify-funds-available',
    protect,
    authorize('owner', 'admin', 'manager', 'financial', 'supervisor', 'super_admin'),
    async (req, res) => {
        try {
            const instId =
                req.institutionId ||
                req.institution?._id ||
                req.user?.activeInstitution?._id ||
                req.user?.activeInstitution ||
                req.user?.institution?._id ||
                req.user?.institution;

            if (!instId) {
                return res.status(400).json({
                    success: false,
                    message: 'Instituição não identificada para enviar notificações.',
                });
            }

            const institution = await Institution.findById(instId).select('name');
            const instName = institution?.name || 'a nossa instituição';

            let currentBalance = 0;
            try {
                currentBalance = await cashflowService.getCurrentBalance(instId);
            } catch (balErr) {
                console.warn('[NotifyFunds] Não foi possível calcular saldo actual:', balErr.message);
            }

            const title = String(req.body?.title || '').trim() || 'Saldo Disponível!';
            const message =
                String(req.body?.message || '').trim() ||
                `A ${instName} tem saldo disponível para novos empréstimos! Aceda à app TaquiMola para simular e solicitar o seu crédito.`;
            const onlyVerified = req.body?.onlyVerified === true;

            const clientQuery = {
                institution: instId,
                role: 'client',
                isBlocked: { $ne: true },
                isActive: { $ne: false },
            };
            if (onlyVerified) {
                clientQuery.isVerified = true;
            }

            const clients = await User.find(clientQuery).select('_id pushToken webPushSubscriptions');

            if (!clients.length) {
                return res.json({
                    success: true,
                    message: 'Nenhum cliente elegível encontrado para notificar.',
                    data: {
                        totalClients: 0,
                        notifiedInApp: 0,
                        nativeTokensTargeted: 0,
                        webPushSent: 0,
                        currentBalance,
                    },
                });
            }

            const docs = clients.map((client) => ({
                user: client._id,
                institution: instId,
                type: 'funds_available',
                title,
                message,
                channel: 'push',
                metadata: {
                    source: 'funds_available',
                    institutionId: String(instId),
                    type: 'funds_available',
                    url: '/',
                },
            }));

            const inserted = await Notification.insertMany(docs);
            const insertedIds = inserted.map((n) => n._id);

            const pushPayload = {
                title,
                message,
                metadata: {
                    source: 'funds_available',
                    institutionId: String(instId),
                    type: 'funds_available',
                    url: '/',
                },
            };

            const uniqueTokens = Array.from(
                new Set(clients.map((c) => c.pushToken).filter((t) => typeof t === 'string' && t.trim().length > 0))
            );

            let nativeResult = null;
            if (uniqueTokens.length > 0) {
                nativeResult = await pushNotificationService.sendToMultipleDevices(uniqueTokens, pushPayload);
            }

            const webClients = clients.filter(
                (c) => Array.isArray(c.webPushSubscriptions) && c.webPushSubscriptions.length > 0
            );
            let webPushSent = 0;
            if (webClients.length > 0) {
                const webResults = await Promise.allSettled(
                    webClients.map((client) => pushNotificationService.sendWebPushToUser(client, pushPayload))
                );
                for (const item of webResults) {
                    if (item.status === 'fulfilled' && item.value?.sentCount > 0) {
                        webPushSent += item.value.sentCount;
                    }
                }
            }

            const anyNativeSuccess = Boolean(nativeResult?.expo?.success || (nativeResult?.fcm?.successCount || 0) > 0);
            if ((anyNativeSuccess || webPushSent > 0) && insertedIds.length > 0) {
                await Notification.updateMany(
                    { _id: { $in: insertedIds } },
                    { $set: { sent: true, sentAt: new Date() } }
                ).catch(() => {});
            }

            await AuditLog.create({
                institution: instId,
                user: req.user._id,
                action: 'create',
                entityType: 'Notification',
                changes: {
                    after: {
                        type: 'funds_available',
                        title,
                        message,
                        onlyVerified,
                        totalClients: clients.length,
                        nativeTokensTargeted: uniqueTokens.length,
                        webPushSent,
                        currentBalance,
                    },
                },
                severity: 'medium',
                metadata: { path: req.originalUrl, method: req.method },
            }).catch(() => {});

            res.json({
                success: true,
                message: `Notificação de saldo disponível enviada para ${clients.length} cliente(s).`,
                data: {
                    totalClients: clients.length,
                    notifiedInApp: inserted.length,
                    nativeTokensTargeted: uniqueTokens.length,
                    webPushSent,
                    currentBalance,
                },
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                message: 'Erro ao notificar clientes sobre saldo disponível',
                error: error.message,
            });
        }
    }
);

export default router;
