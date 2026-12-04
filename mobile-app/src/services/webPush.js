import { Platform } from 'react-native';
import api from './api';

export function isWebPushSupported() {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof navigator === 'undefined') {
        return false;
    }
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function getWebPushPermission() {
    if (!isWebPushSupported()) return 'unsupported';
    return window.Notification.permission;
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

async function getReadyRegistration() {
    let registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
        registration = await navigator.serviceWorker.register('/sw.js');
    }
    return navigator.serviceWorker.ready;
}

export async function subscribeToWebPush() {
    if (!isWebPushSupported()) {
        return { success: false, reason: 'unsupported' };
    }

    let permission = window.Notification.permission;
    if (permission === 'default') {
        permission = await window.Notification.requestPermission();
    }
    if (permission !== 'granted') {
        return { success: false, permission };
    }

    const vapidRes = await api.get('/notifications/vapid-public-key');
    const publicKey = vapidRes?.data?.data?.publicKey;
    if (!publicKey) {
        return { success: false, reason: 'missing_vapid_key' };
    }

    const registration = await getReadyRegistration();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
        subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
    }

    const subJson = subscription.toJSON();
    await api.post('/notifications/web-subscribe', {
        subscription: subJson,
        userAgent: navigator.userAgent,
    });

    return { success: true, subscription: subJson };
}

export async function syncWebPushIfGranted() {
    if (!isWebPushSupported() || window.Notification.permission !== 'granted') {
        return { success: false, skipped: true };
    }
    try {
        return await subscribeToWebPush();
    } catch (error) {
        console.warn('Falha ao sincronizar Web Push:', error?.message || error);
        return { success: false, error: error?.message };
    }
}

export async function unsubscribeFromWebPush() {
    if (!isWebPushSupported()) return;
    try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = registration ? await registration.pushManager.getSubscription() : null;
        if (!subscription) return;

        const endpoint = subscription.endpoint;
        try {
            await api.post('/notifications/web-unsubscribe', { endpoint });
        } catch (_err) {
            // Melhor esforço antes de limpar sessão
        }
        await subscription.unsubscribe();
    } catch (error) {
        console.warn('Erro ao remover subscrição Web Push:', error?.message || error);
    }
}
