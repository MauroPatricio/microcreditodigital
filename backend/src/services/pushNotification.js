import admin from 'firebase-admin';
import { Expo } from 'expo-server-sdk';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import webPushService from './webPushService.js';

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Serviço unificado de notificações push via Expo Push API e Firebase Cloud Messaging (FCM v1)
 */
const serializeFcmData = (metadata = {}) => {
    const out = {};
    if (!metadata || typeof metadata !== 'object') return out;
    for (const [k, v] of Object.entries(metadata)) {
        if (v !== undefined && v !== null) {
            out[k] = typeof v === 'string' ? v : JSON.stringify(v);
        }
    }
    return out;
};

class PushNotificationService {
    constructor() {
        this.initialized = false;
        this.expo = new Expo();
        this.initializeFirebase();
    }

    initializeFirebase() {
        try {
            let serviceAccount = null;

            if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY && process.env.FIREBASE_CLIENT_EMAIL) {
                serviceAccount = {
                    type: 'service_account',
                    project_id: process.env.FIREBASE_PROJECT_ID,
                    private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
                    client_email: process.env.FIREBASE_CLIENT_EMAIL
                };
            } else {
                const envFile = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;
                let candidatePath = envFile ? path.resolve(BACKEND_ROOT, envFile) : null;

                if (!candidatePath || !fs.existsSync(candidatePath)) {
                    const files = fs.existsSync(BACKEND_ROOT) ? fs.readdirSync(BACKEND_ROOT) : [];
                    const jsonMatch = files.find((f) => f.endsWith('.json') && f.includes('-firebase-adminsdk-'));
                    if (jsonMatch) {
                        candidatePath = path.join(BACKEND_ROOT, jsonMatch);
                    }
                }

                if (candidatePath && fs.existsSync(candidatePath)) {
                    serviceAccount = JSON.parse(fs.readFileSync(candidatePath, 'utf8'));
                }
            }

            if (!serviceAccount?.project_id || !serviceAccount?.private_key || !serviceAccount?.client_email) {
                console.warn('⚠️  Firebase não configurado. Apenas tokens Expo serão encaminhados via Expo Push Service.');
                return;
            }

            if (!admin.apps.length) {
                admin.initializeApp({
                    credential: admin.credential.cert(serviceAccount)
                });
            }

            this.initialized = true;
            console.log('✅ Firebase inicializado com sucesso');
        } catch (error) {
            console.error('❌ Erro ao inicializar Firebase:', error.message);
            this.initialized = false;
        }
    }

    async sendViaExpo(tokens, notification) {
        const validTokens = tokens.filter((t) => Expo.isExpoPushToken(t));
        if (validTokens.length === 0) {
            return { success: false, error: 'Nenhum token Expo válido' };
        }
        const messages = validTokens.map((to) => ({
            to,
            sound: 'default',
            priority: 'high',
            channelId: notification.channelId || 'default',
            title: notification.title,
            body: notification.message,
            data: notification.metadata || {}
        }));
        const chunks = this.expo.chunkPushNotifications(messages);
        const tickets = [];
        for (const chunk of chunks) {
            const ticketChunk = await this.expo.sendPushNotificationsAsync(chunk);
            for (const ticket of ticketChunk) {
                if (ticket?.status === 'error') {
                    console.warn('⚠️  Expo Push ticket error:', ticket.message, ticket.details || '');
                }
            }
            tickets.push(...ticketChunk);
        }
        return { success: true, tickets };
    }

    /**
     * Enviar notificação push para um dispositivo (Expo Push Token ou FCM)
     */
    async sendToDevice(token, notification) {
        if (!token) {
            return { success: false, error: 'Token de dispositivo ausente' };
        }

        if (Expo.isExpoPushToken(token)) {
            try {
                return await this.sendViaExpo([token], notification);
            } catch (error) {
                console.error('Erro ao enviar push via Expo:', error.message);
                return { success: false, error: error.message };
            }
        }

        if (!this.initialized) {
            return { success: false, error: 'Firebase não inicializado' };
        }

        try {
            const message = {
                notification: {
                    title: notification.title,
                    body: notification.message
                },
                data: serializeFcmData(notification.metadata),
                token
            };

            const response = await admin.messaging().send(message);

            return {
                success: true,
                messageId: response
            };
        } catch (error) {
            console.error('Erro ao enviar push notification:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Enviar notificação para múltiplos dispositivos
     */
    async sendToMultipleDevices(tokens = [], notification) {
        const expoTokens = tokens.filter((t) => Expo.isExpoPushToken(t));
        const fcmTokens = tokens.filter((t) => t && !Expo.isExpoPushToken(t));

        const results = { success: true, expo: null, fcm: null };

        if (expoTokens.length > 0) {
            try {
                results.expo = await this.sendViaExpo(expoTokens, notification);
            } catch (error) {
                results.expo = { success: false, error: error.message };
            }
        }

        if (fcmTokens.length > 0) {
            if (!this.initialized) {
                results.fcm = { success: false, error: 'Firebase não inicializado' };
            } else {
                try {
                    const message = {
                        notification: {
                            title: notification.title,
                            body: notification.message
                        },
                        data: serializeFcmData(notification.metadata),
                        tokens: fcmTokens
                    };
                    const response = await admin.messaging().sendEachForMulticast(message);
                    results.fcm = {
                        success: true,
                        successCount: response.successCount,
                        failureCount: response.failureCount,
                        responses: response.responses
                    };
                } catch (error) {
                    console.error('Erro ao enviar push notifications:', error.message);
                    results.fcm = { success: false, error: error.message };
                }
            }
        }

        return results;
    }

    async sendWebPushToUser(user, notification) {
        const subs = Array.isArray(user?.webPushSubscriptions) ? user.webPushSubscriptions : [];
        if (subs.length === 0) {
            return { success: false, sentCount: 0, failedCount: 0 };
        }

        let sentCount = 0;
        let failedCount = 0;
        const expiredEndpoints = [];

        for (const sub of subs) {
            const res = await webPushService.sendWebPush(sub, notification);
            if (res.success) {
                sentCount += 1;
            } else {
                failedCount += 1;
                if (res.expired && sub.endpoint) {
                    expiredEndpoints.push(sub.endpoint);
                }
            }
        }

        if (expiredEndpoints.length > 0 && user?._id) {
            try {
                await mongoose.model('User').updateOne(
                    { _id: user._id },
                    { $pull: { webPushSubscriptions: { endpoint: { $in: expiredEndpoints } } } }
                );
            } catch (pullErr) {
                console.warn('Erro ao limpar subscrições Web Push expiradas:', pullErr.message);
            }
        }

        return { success: sentCount > 0, sentCount, failedCount };
    }

    async sendToUser(userId, notification) {
        if (!userId) {
            return { success: false, error: 'userId ausente' };
        }
        try {
            const User = mongoose.model('User');
            const user = await User.findById(userId).select('pushToken webPushSubscriptions');
            if (!user) {
                return { success: false, error: 'Utilizador não encontrado' };
            }

            let nativeResult = null;
            if (user.pushToken) {
                nativeResult = await this.sendToDevice(user.pushToken, notification);
            }

            let webResult = null;
            if (Array.isArray(user.webPushSubscriptions) && user.webPushSubscriptions.length > 0) {
                webResult = await this.sendWebPushToUser(user, notification);
            }

            return {
                success: Boolean(nativeResult?.success || webResult?.success),
                nativeResult,
                webResult,
            };
        } catch (error) {
            console.error('Erro em sendToUser:', error.message);
            return { success: false, error: error.message };
        }
    }

    /**
     * Enviar notificação para um tópico
     */
    async sendToTopic(topic, notification) {
        if (!this.initialized) {
            return { success: false, error: 'Firebase não inicializado' };
        }

        try {
            const message = {
                notification: {
                    title: notification.title,
                    body: notification.message
                },
                data: serializeFcmData(notification.metadata),
                topic
            };

            const response = await admin.messaging().send(message);

            return {
                success: true,
                messageId: response
            };
        } catch (error) {
            console.error('Erro ao enviar push notification para tópico:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }
}

export default new PushNotificationService();
