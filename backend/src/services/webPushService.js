import * as webpush from 'web-push';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VAPID_FILE = path.resolve(__dirname, '..', '..', '.vapid-keys.json');

let cachedKeys = null;
let configured = false;

function loadOrCreateVapidKeys() {
    if (cachedKeys) return cachedKeys;

    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
        cachedKeys = {
            publicKey: process.env.VAPID_PUBLIC_KEY.trim(),
            privateKey: process.env.VAPID_PRIVATE_KEY.trim(),
        };
        return cachedKeys;
    }

    try {
        if (fs.existsSync(VAPID_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
            if (parsed?.publicKey && parsed?.privateKey) {
                cachedKeys = parsed;
                return cachedKeys;
            }
        }
    } catch (err) {
        console.warn('⚠️  Não foi possível ler .vapid-keys.json:', err.message);
    }

    const generated = webpush.generateVAPIDKeys();
    cachedKeys = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
    };

    try {
        fs.writeFileSync(VAPID_FILE, JSON.stringify(cachedKeys, null, 2), 'utf8');
        console.log('🔐 Chaves VAPID geradas e guardadas em .vapid-keys.json');
    } catch (err) {
        console.warn('⚠️  Não foi possível gravar .vapid-keys.json:', err.message);
    }

    return cachedKeys;
}

function ensureInitialized() {
    const keys = loadOrCreateVapidKeys();
    if (!configured) {
        const subject = process.env.VAPID_SUBJECT || 'mailto:suporte@taquimola.com';
        webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
        configured = true;
    }
    return keys;
}

export function getVapidPublicKey() {
    const keys = ensureInitialized();
    return keys.publicKey;
}

export async function sendWebPush(subscription, payload = {}) {
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
        return { success: false, error: 'Subscrição Web Push inválida' };
    }

    ensureInitialized();

    const metadata = payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {};
    const bodyText = payload.body || payload.message || '';
    const jsonPayload = JSON.stringify({
        title: payload.title || 'TaquiMola',
        body: bodyText,
        icon: payload.icon || '/icon-192.png',
        badge: payload.badge || '/icon-192.png',
        tag: payload.tag || metadata.type || 'taquimola-notification',
        data: {
            url: payload.url || '/',
            ...metadata,
        },
    });

    try {
        await webpush.sendNotification(
            {
                endpoint: subscription.endpoint,
                keys: {
                    p256dh: subscription.keys.p256dh,
                    auth: subscription.keys.auth,
                },
            },
            jsonPayload
        );
        return { success: true };
    } catch (err) {
        const statusCode = err?.statusCode;
        const expired = statusCode === 404 || statusCode === 410;
        return {
            success: false,
            expired,
            statusCode,
            error: err?.message || 'Erro ao enviar Web Push',
        };
    }
}

export default {
    getVapidPublicKey,
    sendWebPush,
};
