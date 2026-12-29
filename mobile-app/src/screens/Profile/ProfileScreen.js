import React, { useState, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Alert,
    ScrollView,
    Modal,
    Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useAlert } from '../../context/AlertContext';
import { registerForPushNotificationsAsync, updatePushTokenOnServer } from '../../services/pushNotificationService';
import { isWebPushSupported, getWebPushPermission, subscribeToWebPush } from '../../services/webPush';
import { notificationService } from '../../services';
import { PRIVACY_POLICY_URL, TERMS_URL, openLegalUrl } from '../../constants/legal';
import { FileText, LogOut, Trash2, PenTool, ChevronRight, ShieldAlert, ShieldCheck, Clock, AlertCircle, Building2, Compass, Bell, CheckCircle2, Shield } from 'lucide-react-native';
import SecureDocumentImage from '../../components/SecureDocumentImage';

export default function ProfileScreen({ navigation }) {
    const { user, logout, deleteAccount, updateUser } = useAuth();
    const { showAlert } = useAlert();
    const [isDeleteModalVisible, setDeleteModalVisible] = useState(false);
    const [webPushPerm, setWebPushPerm] = useState(() => (Platform.OS === 'web' ? getWebPushPermission() : 'native'));
    const [notifBusy, setNotifBusy] = useState(false);

    useFocusEffect(
        useCallback(() => {
            if (updateUser) {
                updateUser();
            }
            if (Platform.OS === 'web') {
                setWebPushPerm(getWebPushPermission());
            }
        }, [])
    );

    const handleConfigurePush = async () => {
        if (notifBusy) return;
        setNotifBusy(true);
        try {
            if (Platform.OS === 'web') {
                if (!isWebPushSupported()) {
                    showAlert(
                        'Web Push Indisponível',
                        'Este navegador não suporta notificações Web Push. No iPhone, adicione a app ao ecrã principal pelo Safari.',
                        'warning'
                    );
                    return;
                }
                const res = await subscribeToWebPush();
                const currentPerm = getWebPushPermission();
                setWebPushPerm(currentPerm);
                if (res.success) {
                    showAlert('Sucesso', 'Notificações Push activadas neste dispositivo!', 'success');
                } else if (currentPerm === 'denied') {
                    showAlert(
                        'Permissão Bloqueada',
                        'As notificações estão bloqueadas nas definições do navegador. Altere a permissão do site para "Permitir".',
                        'warning'
                    );
                } else {
                    showAlert('Aviso', 'Não foi possível activar as notificações neste momento.', 'warning');
                }
            } else {
                const token = await registerForPushNotificationsAsync();
                if (token) {
                    await updatePushTokenOnServer(token);
                    showAlert('Sucesso', 'Dispositivo sincronizado para receber notificações push!', 'success');
                } else {
                    showAlert(
                        'Permissão Necessária',
                        'Verifique se as notificações estão permitidas nas definições do telemóvel (requer dispositivo físico).',
                        'warning'
                    );
                }
            }
        } catch (err) {
            showAlert('Erro', err?.response?.data?.message || err?.message || 'Erro ao configurar notificações.', 'error');
        } finally {
            setNotifBusy(false);
        }
    };

    const handleSendTestNotification = async () => {
        if (notifBusy) return;
        setNotifBusy(true);
        try {
            await notificationService.sendTestNotification();
            showAlert(
                'Teste Enviado',
                'Notificação de teste criada! Verifique o sino no ecrã inicial e a barra de notificações do dispositivo.',
                'success'
            );
        } catch (err) {
            showAlert('Erro', err?.response?.data?.message || 'Não foi possível enviar a notificação de teste.', 'error');
        } finally {
            setNotifBusy(false);
        }
    };

    const pushStatusSubtitle = Platform.OS === 'web'
        ? (webPushPerm === 'granted'
            ? 'Activas neste navegador (toque para ressincronizar)'
            : webPushPerm === 'denied'
                ? 'Bloqueadas nas definições do navegador'
                : webPushPerm === 'unsupported'
                    ? 'Não suportado neste navegador'
                    : 'Por activar neste navegador')
        : (user?.pushToken ? 'Dispositivo registado (toque para actualizar)' : 'Activar alertas no telemóvel');

    const handleLogout = () => {
        showAlert(
            'Terminar Sessão',
            'Tem a certeza que deseja sair da sua conta?',
            [
                { text: 'Cancelar', style: 'cancel' },
                { text: 'Sair', style: 'destructive', onPress: logout }
            ],
            'warning'
        );
    };

    const handleDeleteAccount = () => {
        setDeleteModalVisible(true);
    };

    const ProfileOption = ({ icon, title, subtitle, onPress, destructive }) => (
        <TouchableOpacity 
            style={styles.optionBtn} 
            onPress={onPress}
            activeOpacity={0.7}
        >
            <View style={[styles.iconBox, destructive && { backgroundColor: '#fee2e2' }]}>
                {icon}
            </View>
            <View style={styles.optionTextContainer}>
                <Text style={[styles.optionTitle, destructive && { color: '#ef4444' }]}>{title}</Text>
                {subtitle && <Text style={styles.optionSubtitle}>{subtitle}</Text>}
            </View>
            <ChevronRight size={20} color={destructive ? '#ef4444' : '#cbd5e1'} />
        </TouchableOpacity>
    );

    const institutionName = user?.activeInstitution?.name || user?.institution?.name || 'Sem Instituição';
    const userDocs = Array.isArray(user?.documents) ? user.documents : [];
    const selfieDocs = userDocs.filter(d => d && d.type === 'selfie' && d._id);
    const selfieDoc = selfieDocs.length > 0 ? selfieDocs[selfieDocs.length - 1] : null;
    const hasIdentityFront = userDocs.some(d => d && (d.type === 'identity_card' || d.type === 'bi'));
    const hasIdentityBack = userDocs.some(d => d && d.type === 'identity_back');
    const hasSelfieDoc = userDocs.some(d => d && d.type === 'selfie');
    const hasAllIdentityPhotos = hasIdentityFront && hasIdentityBack && hasSelfieDoc;
    const isIdentityMismatch =
        user?.identityVerification?.status === 'mismatch' ||
        userDocs.some(d => d && ['identity_card', 'identity_back', 'bi', 'selfie'].includes(d.type) && Boolean(d.rejectionReason));

    const unverifiedBadgeLabel = isIdentityMismatch
        ? 'Não Elegível • Fotos do BI e Selfie Divergentes'
        : !hasIdentityFront && !hasIdentityBack && !hasSelfieDoc
            ? 'Não Verificada • Enviar BI (Frente/Verso) e Selfie'
            : !hasIdentityFront && !hasIdentityBack
                ? 'Falta Frente e Verso do BI • Completar'
                : !hasIdentityFront
                    ? 'Falta Frente do BI • Completar'
                    : !hasIdentityBack
                        ? 'Falta Verso do BI • Completar'
                        : !hasSelfieDoc
                            ? 'Falta Foto do Cliente (Selfie) • Completar'
                            : 'Documentação em Análise • Ver Estado';

    return (
        <SafeAreaView style={styles.safeArea}>
            <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
                
                <View style={styles.header}>
                    <Text style={styles.headerTitle}>Meu Perfil</Text>
                </View>

                <View style={styles.profileCard}>
                    <TouchableOpacity
                        style={styles.avatar}
                        onPress={() => navigation.navigate('DocumentCenter')}
                        activeOpacity={0.85}
                    >
                        {selfieDoc?._id ? (
                            <SecureDocumentImage
                                documentId={selfieDoc._id}
                                style={styles.avatarImage}
                                fallback={
                                    <Text style={styles.avatarText}>
                                        {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
                                    </Text>
                                }
                            />
                        ) : (
                            <Text style={styles.avatarText}>
                                {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
                            </Text>
                        )}
                    </TouchableOpacity>
                    <Text style={styles.userName}>{user?.name || 'Utilizador'}</Text>
                    
                    <View style={styles.institutionContainer}>
                        <Text style={styles.institutionText}>{institutionName}</Text>
                    </View>

                    <Text style={styles.userContact}>{user?.email || 'Sem email'}</Text>
                    <Text style={styles.userContact}>{user?.phone || 'Sem telefone'}</Text>
                    
                    {user?.isVerified && !isIdentityMismatch ? (
                        <View style={[styles.badgeContainer, { backgroundColor: '#d1fae5', borderColor: '#a7f3d0', borderWidth: 1 }]}>
                            <ShieldCheck size={14} color="#059669" />
                            <Text style={[styles.badgeText, { color: '#059669' }]}>Conta Verificada</Text>
                        </View>
                    ) : (!isIdentityMismatch && hasAllIdentityPhotos) ? (
                        <TouchableOpacity
                            style={[styles.badgeContainer, { backgroundColor: '#fef3c7', borderColor: '#fde68a', borderWidth: 1 }]}
                            onPress={() => navigation.navigate('DocumentCenter')}
                            activeOpacity={0.8}
                        >
                            <Clock size={14} color="#d97706" />
                            <Text style={[styles.badgeText, { color: '#d97706' }]}>Documentação em Análise • Ver Estado</Text>
                        </TouchableOpacity>
                    ) : (
                        <TouchableOpacity
                            style={[styles.badgeContainer, { backgroundColor: '#fee2e2', borderColor: '#fecaca', borderWidth: 1 }]}
                            onPress={() => navigation.navigate('DocumentCenter')}
                            activeOpacity={0.8}
                        >
                            <AlertCircle size={14} color="#dc2626" />
                            <Text style={[styles.badgeText, { color: '#dc2626' }]}>{unverifiedBadgeLabel}</Text>
                        </TouchableOpacity>
                    )}
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Gestão e Documentos</Text>
                    
                    <ProfileOption 
                        icon={<FileText size={22} color="#3b82f6" />}
                        title="Centro de Documentos"
                        subtitle="Gerir BI, NUIT, Comprovativos"
                        onPress={() => navigation.navigate('DocumentCenter')}
                    />
                    
                    <ProfileOption 
                        icon={<PenTool size={22} color="#8b5cf6" />}
                        title="Assinar Contrato"
                        subtitle="Selecionar contrato em Meus Créditos"
                        onPress={() => navigation.navigate('MyCredits')}
                    />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Ajuda e Apresentação</Text>

                    <ProfileOption
                        icon={<Compass size={22} color="#0284c7" />}
                        title="Apresentação do Aplicativo"
                        subtitle="Rever introdução e funcionalidades do TaquiMola"
                        onPress={() => navigation.navigate('OnboardingReplay', { mode: 'replay' })}
                    />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Notificações</Text>

                    <ProfileOption
                        icon={<Bell size={22} color="#1D4ED8" />}
                        title="Notificações Push"
                        subtitle={pushStatusSubtitle}
                        onPress={handleConfigurePush}
                    />

                    <ProfileOption
                        icon={<CheckCircle2 size={22} color="#10b981" />}
                        title="Enviar Notificação de Teste"
                        subtitle="Testar alerta no sino e no dispositivo"
                        onPress={handleSendTestNotification}
                    />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Privacidade e Termos</Text>

                    <ProfileOption
                        icon={<Shield size={22} color="#0284c7" />}
                        title="Política de Privacidade"
                        subtitle="Como protegemos e tratamos os seus dados"
                        onPress={() => openLegalUrl(PRIVACY_POLICY_URL)}
                    />

                    <ProfileOption
                        icon={<FileText size={22} color="#475569" />}
                        title="Termos e Condições"
                        subtitle="Regras de utilização da plataforma TaquiMola"
                        onPress={() => openLegalUrl(TERMS_URL)}
                    />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Opções de Conta</Text>
                    
                    <ProfileOption 
                        icon={<LogOut size={22} color="#64748b" />}
                        title="Terminar Sessão"
                        onPress={handleLogout}
                    />
                    
                    <ProfileOption 
                        icon={<Trash2 size={22} color="#ef4444" />}
                        title="Apagar Conta"
                        subtitle="Desativar conta permanentemente"
                        destructive={true}
                        onPress={handleDeleteAccount}
                    />
                </View>

            </ScrollView>

            <Modal
                visible={isDeleteModalVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setDeleteModalVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <View style={styles.modalIconBox}>
                            <Trash2 size={36} color="#ef4444" />
                        </View>
                        <Text style={styles.modalTitle}>Apagar Conta</Text>
                        <Text style={styles.modalText}>
                            Esta ação irá desativar a sua conta permanentemente e todos os seus dados serão removidos.
                        </Text>
                        <Text style={styles.modalTextBold}>
                            Deseja mesmo continuar? Ação irreversível.
                        </Text>
                        
                        <View style={styles.modalActions}>
                            <TouchableOpacity 
                                style={styles.modalBtnCancel} 
                                onPress={() => setDeleteModalVisible(false)}
                                activeOpacity={0.7}
                            >
                                <Text style={styles.modalBtnCancelText}>Cancelar</Text>
                            </TouchableOpacity>
                            
                            <TouchableOpacity 
                                style={styles.modalBtnDelete} 
                                onPress={() => {
                                    setDeleteModalVisible(false);
                                    deleteAccount();
                                }}
                                activeOpacity={0.7}
                            >
                                <Text style={styles.modalBtnDeleteText}>Sim, Apagar</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#f4f7fb' },
    container: { flex: 1 },
    scrollContent: { padding: 20, paddingBottom: 100 },
    
    header: { marginBottom: 24, marginTop: 10 },
    headerTitle: { fontSize: 28, fontWeight: '800', color: '#1e293b', letterSpacing: -0.5 },
    
    profileCard: {
        backgroundColor: '#ffffff',
        borderRadius: 24,
        padding: 30,
        alignItems: 'center',
        marginBottom: 32,
        shadowColor: '#3b82f6',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.08,
        shadowRadius: 24,
        elevation: 5,
    },
    avatar: {
        width: 84,
        height: 84,
        borderRadius: 42,
        backgroundColor: '#3b82f6',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 16,
        overflow: 'hidden',
        borderWidth: 3,
        borderColor: '#dbeafe',
        shadowColor: '#3b82f6',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
        elevation: 4,
    },
    avatarImage: { width: '100%', height: '100%' },
    avatarText: { fontSize: 32, fontWeight: '800', color: '#ffffff' },
    userName: { fontSize: 22, fontWeight: '700', color: '#1e293b', marginBottom: 4 },
    institutionContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
    institutionIcon: { marginRight: 4 },
    institutionText: { fontSize: 15, fontWeight: '600', color: '#64748b' },
    userContact: { fontSize: 14, color: '#64748b', marginBottom: 2 },
    badgeContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#d1fae5',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 12,
        marginTop: 12,
    },
    badgeText: { color: '#10b981', fontSize: 12, fontWeight: '700', marginLeft: 4 },
    
    section: { marginBottom: 24 },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: '#475569', marginBottom: 12, marginLeft: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
    
    optionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        padding: 16,
        borderRadius: 16,
        marginBottom: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.02,
        shadowRadius: 8,
        elevation: 1,
    },
    iconBox: {
        width: 48,
        height: 48,
        borderRadius: 12,
        backgroundColor: '#f1f5f9',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 16,
    },
    optionTextContainer: { flex: 1 },
    optionTitle: { fontSize: 16, fontWeight: '700', color: '#1e293b', marginBottom: 2 },
    optionSubtitle: { fontSize: 13, color: '#94a3b8' },
    
    // Modal Styles
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.75)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    modalContent: {
        backgroundColor: '#ffffff',
        borderRadius: 28,
        padding: 32,
        width: '100%',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 24 },
        shadowOpacity: 0.15,
        shadowRadius: 32,
        elevation: 10,
    },
    modalIconBox: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: '#fef2f2',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 24,
    },
    modalTitle: {
        fontSize: 26,
        fontWeight: '800',
        color: '#0f172a',
        marginBottom: 12,
        letterSpacing: -0.5,
    },
    modalText: {
        fontSize: 16,
        color: '#64748b',
        textAlign: 'center',
        marginBottom: 12,
        lineHeight: 24,
    },
    modalTextBold: {
        fontSize: 15,
        color: '#ef4444',
        fontWeight: '700',
        textAlign: 'center',
        marginBottom: 36,
    },
    modalActions: {
        flexDirection: 'row',
        gap: 12,
        width: '100%',
    },
    modalBtnCancel: {
        flex: 1,
        backgroundColor: '#f1f5f9',
        paddingVertical: 18,
        borderRadius: 16,
        alignItems: 'center',
    },
    modalBtnCancelText: {
        color: '#475569',
        fontSize: 16,
        fontWeight: '700',
    },
    modalBtnDelete: {
        flex: 1,
        backgroundColor: '#ef4444',
        paddingVertical: 18,
        borderRadius: 16,
        alignItems: 'center',
        shadowColor: '#ef4444',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 16,
        elevation: 5,
    },
    modalBtnDeleteText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '700',
    },
});
