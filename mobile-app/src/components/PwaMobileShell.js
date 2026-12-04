import React, { useEffect, useState } from 'react';
import { Platform, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Bell, X, Smartphone } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import {
    isWebPushSupported,
    getWebPushPermission,
    subscribeToWebPush,
    syncWebPushIfGranted,
} from '../services/webPush';

const PUSH_BANNER_DISMISSED_KEY = 'taquimola_push_banner_dismissed';
const IOS_BANNER_DISMISSED_KEY = 'taquimola_ios_install_dismissed';

function isIosSafariBrowser() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone === true;
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    return isIos && isSafari && !isStandalone;
}

export default function PwaMobileShell({ children }) {
    if (Platform.OS !== 'web') {
        return <>{children}</>;
    }

    return <WebPwaShell>{children}</WebPwaShell>;
}

function WebPwaShell({ children }) {
    const { isAuthenticated } = useAuth();
    const [permission, setPermission] = useState(() => getWebPushPermission());
    const [dismissedPush, setDismissedPush] = useState(() => {
        try {
            return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(PUSH_BANNER_DISMISSED_KEY) === '1';
        } catch {
            return false;
        }
    });
    const [dismissedIos, setDismissedIos] = useState(() => {
        try {
            return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(IOS_BANNER_DISMISSED_KEY) === '1';
        } catch {
            return false;
        }
    });
    const [subscribing, setSubscribing] = useState(false);
    const [showIosTip] = useState(() => isIosSafariBrowser());

    useEffect(() => {
        if (!isAuthenticated || !isWebPushSupported()) return;
        const current = getWebPushPermission();
        setPermission(current);
        if (current === 'granted') {
            syncWebPushIfGranted();
        }
    }, [isAuthenticated]);

    const handleEnableNotifications = async () => {
        setSubscribing(true);
        try {
            const res = await subscribeToWebPush();
            setPermission(getWebPushPermission());
            if (!res.success && getWebPushPermission() === 'denied') {
                setDismissedPush(true);
            }
        } catch (err) {
            console.warn('Erro ao ativar notificações:', err?.message || err);
        } finally {
            setSubscribing(false);
        }
    };

    const handleDismissPush = () => {
        setDismissedPush(true);
        try {
            if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem(PUSH_BANNER_DISMISSED_KEY, '1');
            }
        } catch {}
    };

    const handleDismissIos = () => {
        setDismissedIos(true);
        try {
            if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem(IOS_BANNER_DISMISSED_KEY, '1');
            }
        } catch {}
    };

    const showPushBanner = isAuthenticated && isWebPushSupported() && permission === 'default' && !dismissedPush;

    return (
        <View style={styles.outerWrapper}>
            <View style={styles.phoneFrame}>
                {showPushBanner && (
                    <View style={styles.pushBanner}>
                        <View style={styles.bannerIconWrap}>
                            <Bell size={16} color="#1D4ED8" />
                        </View>
                        <Text style={styles.bannerText} numberOfLines={2}>
                            Ative notificações para acompanhar créditos e pagamentos
                        </Text>
                        <TouchableOpacity
                            style={styles.activateBtn}
                            onPress={handleEnableNotifications}
                            disabled={subscribing}
                        >
                            {subscribing ? (
                                <ActivityIndicator size="small" color="#fff" />
                            ) : (
                                <Text style={styles.activateBtnText}>Ativar</Text>
                            )}
                        </TouchableOpacity>
                        <TouchableOpacity onPress={handleDismissPush} style={styles.closeBtn} accessibilityLabel="Fechar">
                            <X size={16} color="#64748b" />
                        </TouchableOpacity>
                    </View>
                )}

                {showIosTip && !dismissedIos && (
                    <View style={styles.iosBanner}>
                        <Smartphone size={15} color="#0369a1" />
                        <Text style={styles.iosText}>
                            No iPhone, toque em Partilhar → Adicionar ao ecrã principal para usar como app e receber notificações.
                        </Text>
                        <TouchableOpacity onPress={handleDismissIos} style={styles.closeBtn} accessibilityLabel="Fechar">
                            <X size={15} color="#0369a1" />
                        </TouchableOpacity>
                    </View>
                )}

                <View style={styles.contentArea}>{children}</View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    outerWrapper: {
        flex: 1,
        backgroundColor: '#e2e8f0',
        alignItems: 'center',
        justifyContent: 'center',
    },
    phoneFrame: {
        flex: 1,
        width: '100%',
        maxWidth: 480,
        backgroundColor: '#ffffff',
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.08,
        shadowRadius: 24,
        overflow: 'hidden',
    },
    pushBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#eff6ff',
        borderBottomWidth: 1,
        borderBottomColor: '#bfdbfe',
        paddingVertical: 8,
        paddingHorizontal: 12,
        gap: 8,
    },
    bannerIconWrap: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: '#dbeafe',
        alignItems: 'center',
        justifyContent: 'center',
    },
    bannerText: {
        flex: 1,
        fontSize: 12,
        color: '#1e3a8a',
        fontWeight: '600',
    },
    activateBtn: {
        backgroundColor: '#1D4ED8',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 8,
        minWidth: 58,
        alignItems: 'center',
    },
    activateBtnText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: '700',
    },
    closeBtn: {
        padding: 4,
    },
    iosBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f0f9ff',
        borderBottomWidth: 1,
        borderBottomColor: '#bae6fd',
        paddingVertical: 7,
        paddingHorizontal: 12,
        gap: 8,
    },
    iosText: {
        flex: 1,
        fontSize: 11,
        color: '#0c4a6e',
        lineHeight: 15,
    },
    contentArea: {
        flex: 1,
    },
});
