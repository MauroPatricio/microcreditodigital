import React, { useEffect, useState } from 'react';
import { Platform, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Bell, X, Smartphone, Download } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import {
    isWebPushSupported,
    getWebPushPermission,
    subscribeToWebPush,
    syncWebPushIfGranted,
} from '../services/webPush';

const PUSH_BANNER_DISMISSED_KEY = 'taquimola_push_banner_dismissed';
const IOS_BANNER_DISMISSED_KEY = 'taquimola_ios_install_dismissed';
const ANDROID_INSTALL_DISMISSED_KEY = 'taquimola_android_install_dismissed';

function isStandaloneDisplayMode() {
    if (typeof window === 'undefined') return false;
    return Boolean(
        window.matchMedia?.('(display-mode: standalone)')?.matches ||
        window.navigator?.standalone === true
    );
}

function isIosDevice() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isIosSafariBrowser() {
    if (!isIosDevice() || isStandaloneDisplayMode()) return false;
    const ua = navigator.userAgent || '';
    return /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

function getSessionFlag(key) {
    try {
        return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(key) === '1';
    } catch {
        return false;
    }
}

function setSessionFlag(key) {
    try {
        if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(key, '1');
        }
    } catch {}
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
    const [dismissedPush, setDismissedPush] = useState(() => getSessionFlag(PUSH_BANNER_DISMISSED_KEY));
    const [dismissedIos, setDismissedIos] = useState(() => getSessionFlag(IOS_BANNER_DISMISSED_KEY));
    const [dismissedAndroid, setDismissedAndroid] = useState(() => getSessionFlag(ANDROID_INSTALL_DISMISSED_KEY));
    const [deferredPrompt, setDeferredPrompt] = useState(null);
    const [installingApp, setInstallingApp] = useState(false);
    const [isStandalone, setIsStandalone] = useState(() => isStandaloneDisplayMode());
    const [subscribing, setSubscribing] = useState(false);
    const [showIosBanner] = useState(() => isIosDevice() && !isStandaloneDisplayMode());
    const [iosSafari] = useState(() => isIosSafariBrowser());

    useEffect(() => {
        if (!isAuthenticated || !isWebPushSupported()) return;
        const current = getWebPushPermission();
        setPermission(current);
        if (current === 'granted') {
            syncWebPushIfGranted();
        }
    }, [isAuthenticated]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;

        const handleBeforeInstallPrompt = (e) => {
            e.preventDefault();
            setDeferredPrompt(e);
        };

        const handleAppInstalled = () => {
            setDeferredPrompt(null);
            setIsStandalone(true);
            setDismissedAndroid(true);
        };

        window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        window.addEventListener('appinstalled', handleAppInstalled);

        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
            window.removeEventListener('appinstalled', handleAppInstalled);
        };
    }, []);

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

    const handleInstallAndroidApp = async () => {
        if (!deferredPrompt || installingApp) return;
        setInstallingApp(true);
        try {
            deferredPrompt.prompt();
            const choiceResult = await deferredPrompt.userChoice;
            if (choiceResult?.outcome === 'accepted') {
                setDeferredPrompt(null);
                setDismissedAndroid(true);
            }
        } catch (err) {
            console.warn('Erro ao solicitar instalação PWA:', err?.message || err);
        } finally {
            setInstallingApp(false);
        }
    };

    const handleDismissPush = () => {
        setDismissedPush(true);
        setSessionFlag(PUSH_BANNER_DISMISSED_KEY);
    };

    const handleDismissIos = () => {
        setDismissedIos(true);
        setSessionFlag(IOS_BANNER_DISMISSED_KEY);
    };

    const handleDismissAndroid = () => {
        setDismissedAndroid(true);
        setSessionFlag(ANDROID_INSTALL_DISMISSED_KEY);
    };

    const showPushBanner = isAuthenticated && isWebPushSupported() && permission === 'default' && !dismissedPush;
    const showAndroidBanner = Boolean(deferredPrompt) && !isStandalone && !dismissedAndroid;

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

                {showAndroidBanner && (
                    <View style={styles.installBanner}>
                        <View style={styles.installIconWrap}>
                            <Download size={16} color="#047857" />
                        </View>
                        <Text style={styles.installText} numberOfLines={2}>
                            Instale o aplicativo TaquiMola no seu dispositivo para acesso rápido
                        </Text>
                        <TouchableOpacity
                            style={styles.installBtn}
                            onPress={handleInstallAndroidApp}
                            disabled={installingApp}
                        >
                            {installingApp ? (
                                <ActivityIndicator size="small" color="#fff" />
                            ) : (
                                <Text style={styles.installBtnText}>Instalar</Text>
                            )}
                        </TouchableOpacity>
                        <TouchableOpacity onPress={handleDismissAndroid} style={styles.closeBtn} accessibilityLabel="Fechar">
                            <X size={16} color="#64748b" />
                        </TouchableOpacity>
                    </View>
                )}

                {showIosBanner && !dismissedIos && (
                    <View style={styles.iosBanner}>
                        <Smartphone size={15} color="#0369a1" />
                        <Text style={styles.iosText}>
                            {iosSafari
                                ? 'No iPhone/iPad, toque em Partilhar → Adicionar ao ecrã principal para instalar como app e receber notificações.'
                                : 'Para instalar no iPhone/iPad, abra este link no Safari e toque em Partilhar → Adicionar ao ecrã principal.'}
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
    installBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ecfdf5',
        borderBottomWidth: 1,
        borderBottomColor: '#a7f3d0',
        paddingVertical: 8,
        paddingHorizontal: 12,
        gap: 8,
    },
    installIconWrap: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: '#d1fae5',
        alignItems: 'center',
        justifyContent: 'center',
    },
    installText: {
        flex: 1,
        fontSize: 12,
        color: '#065f46',
        fontWeight: '600',
    },
    installBtn: {
        backgroundColor: '#059669',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 8,
        minWidth: 64,
        alignItems: 'center',
    },
    installBtnText: {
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
