import React, { useState, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Alert,
    ScrollView,
    Modal,
    Platform,
    TextInput,
    ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useAlert } from '../../context/AlertContext';
import { registerForPushNotificationsAsync, updatePushTokenOnServer } from '../../services/pushNotificationService';
import { isWebPushSupported, getWebPushPermission, subscribeToWebPush } from '../../services/webPush';
import { notificationService, clientService } from '../../services';
import { PRIVACY_POLICY_URL, TERMS_URL, openLegalUrl } from '../../constants/legal';
import { FileText, LogOut, Trash2, PenTool, ChevronRight, ShieldAlert, ShieldCheck, Clock, AlertCircle, Building2, Compass, Bell, CheckCircle2, Shield, Edit3, Calendar, X } from 'lucide-react-native';
import SecureDocumentImage from '../../components/SecureDocumentImage';

export default function ProfileScreen({ navigation }) {
    const { user, logout, deleteAccount, updateUser } = useAuth();
    const { showAlert } = useAlert();
    const [isDeleteModalVisible, setDeleteModalVisible] = useState(false);
    const [isEditModalVisible, setEditModalVisible] = useState(false);
    const [editIdentityDocument, setEditIdentityDocument] = useState('');
    const [editDateOfBirth, setEditDateOfBirth] = useState(null);
    const [editDobText, setEditDobText] = useState('');
    const [showDobPicker, setShowDobPicker] = useState(false);
    const [savingProfile, setSavingProfile] = useState(false);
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

    const formatDisplayDate = (dateVal) => {
        if (!dateVal) return 'Não definida';
        const d = new Date(dateVal);
        if (isNaN(d.getTime())) return 'Não definida';
        return d.toLocaleDateString('pt-PT');
    };

    const openEditProfileModal = () => {
        setEditIdentityDocument(user?.identityDocument || '');
        const parsed = user?.dateOfBirth ? new Date(user.dateOfBirth) : null;
        const validDate = parsed && !isNaN(parsed.getTime()) ? parsed : null;
        setEditDateOfBirth(validDate);
        setEditDobText(
            validDate
                ? `${String(validDate.getDate()).padStart(2, '0')}/${String(validDate.getMonth() + 1).padStart(2, '0')}/${validDate.getFullYear()}`
                : ''
        );
        setShowDobPicker(false);
        setEditModalVisible(true);
    };

    const handleDobPickerChange = (event, selectedDate) => {
        setShowDobPicker(false);
        if (selectedDate && !isNaN(selectedDate.getTime())) {
            setEditDateOfBirth(selectedDate);
            setEditDobText(
                `${String(selectedDate.getDate()).padStart(2, '0')}/${String(selectedDate.getMonth() + 1).padStart(2, '0')}/${selectedDate.getFullYear()}`
            );
        }
    };

    const parsePtDateText = (text) => {
        const match = String(text || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (!match) return null;
        const day = Number(match[1]);
        const month = Number(match[2]);
        const year = Number(match[3]);
        const dt = new Date(year, month - 1, day);
        if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null;
        if (dt > new Date()) return null;
        return dt;
    };

    const handleSaveProfileDetails = async () => {
        const cleanBI = String(editIdentityDocument || '').trim();
        let finalDob = editDateOfBirth;

        if (Platform.OS === 'web' && editDobText.trim()) {
            const parsedWeb = parsePtDateText(editDobText);
            if (!parsedWeb) {
                showAlert('Data Inválida', 'Informe a data de nascimento no formato DD/MM/AAAA.', 'warning');
                return;
            }
            finalDob = parsedWeb;
        }

        if (!cleanBI && !finalDob) {
            showAlert('Atenção', 'Preencha o número do BI ou a data de nascimento.', 'warning');
            return;
        }

        setSavingProfile(true);
        try {
            const payload = {};
            if (cleanBI) payload.identityDocument = cleanBI;
            if (finalDob) payload.dateOfBirth = finalDob.toISOString();

            await clientService.updateProfile(user._id, payload);
            if (updateUser) {
                await updateUser();
            }
            setEditModalVisible(false);
            showAlert('Sucesso', 'Dados pessoais atualizados com sucesso!', 'success');
        } catch (err) {
            showAlert('Erro', err?.response?.data?.message || 'Não foi possível atualizar os dados.', 'error');
        } finally {
            setSavingProfile(false);
        }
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
                    <Text style={styles.userContact}>
                        BI: {user?.identityDocument || 'Não informado'} • Nasc.: {formatDisplayDate(user?.dateOfBirth)}
                    </Text>
                    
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
                        icon={<Edit3 size={22} color="#0284c7" />}
                        title="Editar BI e Data de Nascimento"
                        subtitle={`BI: ${user?.identityDocument || 'Por preencher'} • Nasc.: ${formatDisplayDate(user?.dateOfBirth)}`}
                        onPress={openEditProfileModal}
                    />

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
                        icon={<Trash2 size={22} color="#ef4444" />}
                        title="Apagar Conta"
                        subtitle="Desativar conta permanentemente"
                        destructive={true}
                        onPress={handleDeleteAccount}
                    />

                    <ProfileOption 
                        icon={<LogOut size={22} color="#64748b" />}
                        title="Terminar Sessão"
                        onPress={handleLogout}
                    />
                </View>

            </ScrollView>

            <Modal
                visible={isEditModalVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setEditModalVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.editModalContent}>
                        <View style={styles.editModalHeader}>
                            <Text style={styles.editModalTitle}>Editar Dados Pessoais</Text>
                            <TouchableOpacity onPress={() => setEditModalVisible(false)} style={{ padding: 4 }}>
                                <X size={22} color="#64748b" />
                            </TouchableOpacity>
                        </View>

                        <View style={styles.editFieldGroup}>
                            <Text style={styles.editFieldLabel}>Número do BI</Text>
                            <TextInput
                                style={styles.editInput}
                                placeholder="Ex: 110100123456B"
                                placeholderTextColor="#94a3b8"
                                value={editIdentityDocument}
                                onChangeText={setEditIdentityDocument}
                                autoCapitalize="characters"
                            />
                        </View>

                        <View style={styles.editFieldGroup}>
                            <Text style={styles.editFieldLabel}>Data de Nascimento</Text>
                            {Platform.OS === 'web' ? (
                                <TextInput
                                    style={styles.editInput}
                                    placeholder="DD/MM/AAAA"
                                    placeholderTextColor="#94a3b8"
                                    value={editDobText}
                                    onChangeText={setEditDobText}
                                    keyboardType="numbers-and-punctuation"
                                />
                            ) : (
                                <>
                                    <TouchableOpacity
                                        style={styles.editDateBtn}
                                        onPress={() => setShowDobPicker(true)}
                                        activeOpacity={0.8}
                                    >
                                        <Calendar size={18} color="#64748b" style={{ marginRight: 8 }} />
                                        <Text style={{ color: editDateOfBirth ? '#0f172a' : '#94a3b8', fontSize: 15 }}>
                                            {editDateOfBirth ? formatDisplayDate(editDateOfBirth) : 'DD/MM/AAAA'}
                                        </Text>
                                    </TouchableOpacity>
                                    {showDobPicker && (
                                        <DateTimePicker
                                            value={editDateOfBirth || new Date(1995, 0, 1)}
                                            mode="date"
                                            display="default"
                                            onChange={handleDobPickerChange}
                                            maximumDate={new Date()}
                                        />
                                    )}
                                </>
                            )}
                        </View>

                        <View style={styles.modalActions}>
                            <TouchableOpacity
                                style={styles.modalBtnCancel}
                                onPress={() => setEditModalVisible(false)}
                                disabled={savingProfile}
                                activeOpacity={0.7}
                            >
                                <Text style={styles.modalBtnCancelText}>Cancelar</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={styles.editModalBtnSave}
                                onPress={handleSaveProfileDetails}
                                disabled={savingProfile}
                                activeOpacity={0.7}
                            >
                                {savingProfile ? (
                                    <ActivityIndicator size="small" color="#ffffff" />
                                ) : (
                                    <Text style={styles.modalBtnDeleteText}>Guardar</Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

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
    editModalContent: {
        backgroundColor: '#ffffff',
        borderRadius: 24,
        padding: 24,
        width: '100%',
        maxWidth: 420,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 20 },
        shadowOpacity: 0.15,
        shadowRadius: 28,
        elevation: 10,
    },
    editModalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 20,
    },
    editModalTitle: {
        fontSize: 20,
        fontWeight: '800',
        color: '#0f172a',
    },
    editFieldGroup: {
        marginBottom: 16,
    },
    editFieldLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: '#475569',
        marginBottom: 6,
    },
    editInput: {
        borderWidth: 1.5,
        borderColor: '#cbd5e1',
        borderRadius: 12,
        paddingHorizontal: 14,
        height: 50,
        fontSize: 15,
        color: '#0f172a',
        backgroundColor: '#f8fafc',
    },
    editDateBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: '#cbd5e1',
        borderRadius: 12,
        paddingHorizontal: 14,
        height: 50,
        backgroundColor: '#f8fafc',
    },
    editModalBtnSave: {
        flex: 1,
        backgroundColor: '#2563eb',
        paddingVertical: 16,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
