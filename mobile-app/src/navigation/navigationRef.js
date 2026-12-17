import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef();

const notificationListeners = new Set();

export function emitNotificationReceived(payload) {
    notificationListeners.forEach((listener) => {
        try {
            listener(payload);
        } catch (_err) {
            // Ignorar erro em listener individual
        }
    });
}

export function subscribeNotificationReceived(listener) {
    if (typeof listener !== 'function') return () => {};
    notificationListeners.add(listener);
    return () => {
        notificationListeners.delete(listener);
    };
}

export function navigateFromNotification(data = {}, userRole = null) {
    if (!navigationRef.isReady()) return;

    const type = String(data?.type || '');
    const creditId = data?.creditId ? String(data.creditId) : null;

    const rootState = navigationRef.getRootState();
    const routeNames = Array.isArray(rootState?.routeNames) ? rootState.routeNames : [];
    const isOperatorNav =
        ['agent', 'representative', 'collector'].includes(userRole) ||
        routeNames.includes('AgentTabs');

    try {
        if (isOperatorNav) {
            if (type.startsWith('payment_') || type === 'overdue_notice') {
                navigationRef.navigate('AgentTabs', { screen: 'Payments' });
                return;
            }
            if (type === 'document_update') {
                navigationRef.navigate('DocumentCenter');
                return;
            }
            navigationRef.navigate('AgentTabs', { screen: 'AgentHome' });
            return;
        }

        if (type === 'funds_available') {
            navigationRef.navigate('MainTabs', { screen: 'CreditSimulator' });
            return;
        }

        if (
            [
                'credit_approved',
                'credit_disbursed',
                'credit_rejected',
                'credit_requested',
                'credit_correction',
                'payment_reminder',
                'overdue_notice',
                'late_fee_applied'
            ].includes(type)
        ) {
            if (creditId) {
                navigationRef.navigate('CreditDetails', { creditId });
            } else {
                navigationRef.navigate('MainTabs', { screen: 'MyCredits' });
            }
            return;
        }

        if (['payment_confirmed', 'payment_rejected', 'payment_submitted'].includes(type)) {
            navigationRef.navigate('PaymentHistoryScreen');
            return;
        }

        if (['document_update', 'account_verified'].includes(type)) {
            navigationRef.navigate('DocumentCenter');
        }
    } catch (_err) {
        // Fallback seguro se a rota não estiver montada
    }
}
