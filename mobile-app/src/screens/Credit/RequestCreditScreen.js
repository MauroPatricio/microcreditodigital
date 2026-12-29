import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Alert,
    ActivityIndicator,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    TextInput,
    Modal,
    Image
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CreditCard, Smartphone, CheckCircle, AlertCircle, Shield, Camera, Trash2, Plus, X, Image as ImageIcon, Clock } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { creditService } from '../../services';
import api, { API_URL } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export default function RequestCreditScreen({ route, navigation }) {
    const { user } = useAuth();
    const { amount, term, periodicity, totalPayable, interestRate, dueDate } = route.params || {};
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [disbursementMethod, setDisbursementMethod] = useState('mpesa');
    const [accountNumber, setAccountNumber] = useState(user?.phone || '');
    const [showSuccessModal, setShowSuccessModal] = useState(false);

    // Prazo máximo de 21 dias no mobile
    const effectiveTerm = Math.min(Number(term) || 15, 21);
    const [calculatedTotalPayable, setCalculatedTotalPayable] = useState(totalPayable || null);

    useEffect(() => {
        if (!totalPayable && amount && term) {
            api.post('/credits/simulate', {
                amount: parseFloat(amount),
                term: effectiveTerm,
                periodicity: 'daily'
            }).then(res => {
                if (res.data?.success && res.data?.data?.totalPayable) {
                    setCalculatedTotalPayable(res.data.data.totalPayable);
                }
            }).catch(err => {
                console.log('Erro ao calcular total a pagar:', err);
            });
        }
    }, [amount, term, totalPayable, effectiveTerm]);

    const finalTotalPayable = totalPayable || calculatedTotalPayable || (parseFloat(amount) ? Math.round(parseFloat(amount) * 1.15) : 0);

    // Datas de Solicitação e Data Final de Pagamento
    const today = new Date();
    const todayFormatted = today.toLocaleDateString('pt-MZ');
    const calculatedDueDate = new Date();
    calculatedDueDate.setDate(today.getDate() + effectiveTerm);
    const dueDateFormatted = dueDate 
        ? new Date(dueDate).toLocaleDateString('pt-MZ') 
        : calculatedDueDate.toLocaleDateString('pt-MZ');

    // Estado de validação / análise do cliente
    const [userData, setUserData] = useState(user);
    const [checkingStatus, setCheckingStatus] = useState(true);

    const checkVerificationStatus = useCallback(async () => {
        try {
            setCheckingStatus(true);
            const res = await api.get('/auth/me');
            const currentUser = res.data?.data?.user || res.data?.user || res.data?.data;
            if (currentUser) {
                setUserData(currentUser);
            }
        } catch (e) {
            console.error('Erro ao verificar status do utilizador:', e);
        } finally {
            setCheckingStatus(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            checkVerificationStatus();
        }, [checkVerificationStatus])
    );

    const REQUIRED_DOC_TYPES = ['identity_card', 'identity_back', 'nuit', 'residence_proof', 'income_proof', 'selfie'];
    const userDocs = userData?.documents || [];
    const verifiedDocsCount = userDocs.filter(d => d && d.isVerified && REQUIRED_DOC_TYPES.includes(d.type)).length;
    const allDocsVerified = verifiedDocsCount >= REQUIRED_DOC_TYPES.length;
    const isIdentityMismatch =
        userData?.identityVerification?.status === 'mismatch' ||
        userDocs.some(d => d && ['identity_card', 'identity_back', 'bi', 'selfie'].includes(d.type) && Boolean(d.rejectionReason));
    const mismatchReasonText =
        userData?.identityVerification?.mismatchReason ||
        userDocs.find(d => d && ['identity_card', 'identity_back', 'bi', 'selfie'].includes(d.type) && d.rejectionReason)?.rejectionReason ||
        'A foto do seu BI (frente/verso) e a foto tirada (Selfie) são diferentes. Não é possível autorizar crédito até submeter fotografias válidas que coincidam.';

    // Cliente está validado apenas se não houver divergência facial e estiver verificado
    const isValidated = !isIdentityMismatch && Boolean(userData?.isVerified || allDocsVerified);
    const isPendingAnalysis = !isValidated;

    // Collateral / Garantia States
    const [includeCollateral, setIncludeCollateral] = useState(false);
    const [collateralType, setCollateralType] = useState('vehicle');
    const [customType, setCustomType] = useState('');
    const [collateralDescription, setCollateralDescription] = useState('');
    const [collateralValue, setCollateralValue] = useState('');
    const [collateralPhotos, setCollateralPhotos] = useState([]);
    const [uploadingPhoto, setUploadingPhoto] = useState(false);

    const collateralOptions = [
        { id: 'vehicle', label: 'Veículo' },
        { id: 'real_estate', label: 'Imóvel' },
        { id: 'guarantor', label: 'Fiador' },
        { id: 'equipment', label: 'Equipamento' },
        { id: 'other', label: 'Outro' },
    ];

    const handlePickCollateralPhoto = async () => {
        if (Platform.OS === 'web') {
            try {
                const result = await ImagePicker.launchImageLibraryAsync({
                    mediaTypes: ImagePicker.MediaTypeOptions ? ImagePicker.MediaTypeOptions.Images : 'Images',
                    quality: 0.8,
                });
                if (!result.canceled && result.assets && result.assets[0]) {
                    uploadPhoto(result.assets[0]);
                }
            } catch (e) {
                console.error('Web Library Picker Error:', e);
            }
            return;
        }

        Alert.alert(
            'Foto da Garantia',
            'Como deseja adicionar a foto?',
            [
                {
                    text: 'Tirar Foto (Câmera)',
                    onPress: async () => {
                        try {
                            const permission = await ImagePicker.requestCameraPermissionsAsync();
                            if (!permission.granted) {
                                Alert.alert('Permissão Negada', 'É necessária permissão da câmera para tirar fotos.');
                                return;
                            }
                            const result = await ImagePicker.launchCameraAsync({
                                quality: 0.8,
                                allowsEditing: true,
                            });
                            if (!result.canceled && result.assets && result.assets[0]) {
                                uploadPhoto(result.assets[0]);
                            }
                        } catch (e) {
                            console.error('Camera Picker Error:', e);
                        }
                    }
                },
                {
                    text: 'Escolher da Galeria',
                    onPress: async () => {
                        try {
                            const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
                            if (!permission.granted) {
                                Alert.alert('Permissão Negada', 'É necessária permissão da galeria para selecionar fotos.');
                                return;
                            }
                            const result = await ImagePicker.launchImageLibraryAsync({
                                mediaTypes: ImagePicker.MediaTypeOptions ? ImagePicker.MediaTypeOptions.Images : 'Images',
                                quality: 0.8,
                                allowsEditing: true,
                            });
                            if (!result.canceled && result.assets && result.assets[0]) {
                                uploadPhoto(result.assets[0]);
                            }
                        } catch (e) {
                            console.error('Library Picker Error:', e);
                        }
                    }
                },
                { text: 'Cancelar', style: 'cancel' }
            ]
        );
    };

    const uploadPhoto = async (asset) => {
        setUploadingPhoto(true);
        try {
            const res = await creditService.uploadCollateralPhoto(asset);
            if (res.success && res.photoUrl) {
                setCollateralPhotos(prev => [...prev, res.photoUrl]);
            } else {
                Alert.alert('Erro', res.message || 'Falha ao enviar foto da garantia.');
            }
        } catch (err) {
            console.error('Upload collateral photo error:', err.response?.data || err.message);
            Alert.alert('Erro', err.response?.data?.message || 'Falha ao carregar foto para o servidor.');
        } finally {
            setUploadingPhoto(false);
        }
    };

    const handleRemovePhoto = (index) => {
        setCollateralPhotos(prev => prev.filter((_, i) => i !== index));
    };

    const handleSubmit = async () => {
        setError(null);

        if (isIdentityMismatch) {
            setError(`Não elegível para crédito: ${mismatchReasonText}`);
            Alert.alert(
                'Não Elegível — Fotos Divergentes',
                mismatchReasonText,
                [
                    { text: 'Ir ao Centro de Documentos', onPress: () => navigation.navigate('DocumentCenter') },
                    { text: 'Fechar', style: 'cancel' }
                ]
            );
            return;
        }

        if (isPendingAnalysis) {
            setError('A sua documentação e perfil ainda se encontram em análise pela instituição. Aguarde a validação para poder submeter o crédito.');
            Alert.alert(
                'Documentação em Análise',
                'Os seus documentos foram submetidos com sucesso e encontram-se sob análise da instituição. O pedido de crédito poderá ser concluído assim que a validação for aprovada.',
                [{ text: 'Compreendi' }]
            );
            return;
        }

        const numStr = String(accountNumber).trim();

        if (!numStr) {
            setError('Por favor, informe o número de conta ou telemóvel para receber o valor.');
            return;
        }

        // Validations for disbursement
        const cleanDigits = numStr.replace(/\D/g, '');
        if (disbursementMethod === 'mpesa') {
            if (!/^(?:258)?(84|85)\d{7}$/.test(cleanDigits)) {
                setError('O número M-Pesa deve iniciar com 84 ou 85 (ex.: 840000000 ou 258840000000).');
                return;
            }
        } else if (disbursementMethod === 'emola') {
            if (!/^(?:258)?(86|87)\d{7}$/.test(cleanDigits)) {
                setError('O número e-Mola deve iniciar com 86 ou 87.');
                return;
            }
        } else if (disbursementMethod === 'mkesh') {
            if (!/^(?:258)?(82|83)\d{7}$/.test(cleanDigits)) {
                setError('O número mKesh deve iniciar com 82 ou 83.');
                return;
            }
        } else if (disbursementMethod === 'visa') {
            if (cleanDigits.length < 8) {
                setError('Informe um número de cartão VISA ou conta associada válido.');
                return;
            }
        } else if (disbursementMethod === 'bank_transfer') {
            if (numStr.startsWith('84') || numStr.startsWith('85') || numStr.startsWith('86') || numStr.startsWith('87')) {
                setError('Número de conta bancária inválido (não pode iniciar com 84, 85, 86 ou 87).');
                return;
            }
        }

        // Validations for Collateral
        if (includeCollateral) {
            if (collateralType === 'other' && !customType.trim()) {
                setError('Por favor, informe qual é a garantia no campo "Especificar Garantia".');
                return;
            }
        }

        setLoading(true);
        try {
            const collateralData = includeCollateral ? [{
                type: collateralType,
                customType: collateralType === 'other' ? customType.trim() : undefined,
                description: collateralDescription.trim(),
                value: parseFloat(collateralValue) || 0,
                photos: collateralPhotos
            }] : [];

            const effectiveTerm = Math.min(Number(term) || 15, 21);
            const data = {
                amount: amount,
                term: effectiveTerm,
                periodicity: periodicity || 'daily',
                purpose: 'Empréstimo Pessoal',
                disbursementMethod: disbursementMethod,
                disbursementAccount: numStr,
                bankDetails: {
                    bankName: disbursementMethod,
                    accountNumber: numStr
                },
                collateral: collateralData
            };

            const res = await creditService.request(data);
            if (res.success) {
                setShowSuccessModal(true);
            } else {
                setError(res.message || 'Falha ao solicitar crédito.');
            }
        } catch (err) {
            console.error('Request Credit Error:', err.response?.data || err.message);
            setError(err.response?.data?.message || 'Falha na comunicação com o servidor.');
        } finally {
            setLoading(false);
        }
    };

    const PaymentOption = ({ id, title, icon, color }) => {
        const isActive = disbursementMethod === id;
        return (
            <TouchableOpacity
                style={[styles.paymentOption, isActive && { borderColor: color, backgroundColor: `${color}10` }]}
                onPress={() => {
                    setDisbursementMethod(id);
                    setError(null);
                }}
                activeOpacity={0.7}
            >
                <View style={[styles.iconContainer, { backgroundColor: `${color}20` }]}>
                    {icon}
                </View>
                <Text style={[styles.optionTitle, isActive && { color: color, fontWeight: '700' }]}>{title}</Text>
                {isActive && <CheckCircle size={20} color={color} style={styles.checkIcon} />}
            </TouchableOpacity>
        );
    };

    const getFullImageUrl = (photoUrl) => {
        if (!photoUrl) return '';
        if (photoUrl.startsWith('http')) return photoUrl;
        const apiBase = api.defaults.baseURL || API_URL;
        const serverBase = apiBase.replace('/api', '');
        return `${serverBase}${photoUrl}`;
    };

    return (
        <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 20}
        >
            <ScrollView
                style={styles.container}
                contentContainerStyle={[styles.scrollContent, { paddingBottom: 150 }]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                <View style={styles.pageHeader}>
                    <Text style={styles.pageTitle}>Confirmar Crédito</Text>
                    <Text style={styles.pageSubtitle}>Falta pouco! Escolha como prefere receber o seu dinheiro.</Text>
                </View>

                {isIdentityMismatch && (
                    <View style={{
                        marginBottom: 16,
                        padding: 14,
                        borderRadius: 14,
                        backgroundColor: '#fef2f2',
                        borderWidth: 1.5,
                        borderColor: '#ef4444'
                    }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <AlertCircle size={18} color="#dc2626" />
                            <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#991b1b', flex: 1 }}>
                                Não Elegível para Crédito — Fotos Divergentes
                            </Text>
                        </View>
                        <Text style={{ fontSize: 12.5, color: '#7f1d1d', lineHeight: 18 }}>
                            {mismatchReasonText}
                        </Text>
                        <TouchableOpacity
                            style={{
                                marginTop: 10,
                                alignSelf: 'flex-start',
                                backgroundColor: '#dc2626',
                                paddingHorizontal: 14,
                                paddingVertical: 8,
                                borderRadius: 10
                            }}
                            onPress={() => navigation.navigate('DocumentCenter')}
                        >
                            <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>
                                Reenviar Foto do BI e Selfie
                            </Text>
                        </TouchableOpacity>
                    </View>
                )}

                <View style={styles.summaryCard}>
                    {/* 1. Valor Solicitado */}
                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>Valor Solicitado</Text>
                        <Text style={styles.summaryValueRequested}>{(parseFloat(amount) || 0).toLocaleString('pt-MZ')} MT</Text>
                    </View>

                    <View style={styles.summaryDivider} />

                    {/* 2. Data da Solicitação */}
                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>Data da Solicitação</Text>
                        <Text style={styles.summaryDateValue}>Hoje ({todayFormatted})</Text>
                    </View>

                    <View style={styles.summaryDivider} />

                    {/* 3. Prazo de Pagamento */}
                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>Prazo de Pagamento</Text>
                        <View style={styles.termBadge}>
                            <Clock size={15} color="#2563eb" style={{ marginRight: 6 }} />
                            <Text style={styles.termBadgeText}>{effectiveTerm} Dias</Text>
                        </View>
                    </View>

                    <View style={styles.summaryDivider} />

                    {/* 4. Data Final de Pagamento */}
                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>Data Final de Pagamento</Text>
                        <Text style={[styles.summaryDateValue, { color: '#2563eb', fontWeight: '800' }]}>
                            {dueDateFormatted}
                        </Text>
                    </View>

                    <View style={styles.summaryDivider} />

                    {/* 5. Valor a Pagar */}
                    <View style={styles.summaryRowHighlight}>
                        <View>
                            <Text style={styles.summaryPayableLabel}>Valor a Pagar</Text>
                            <Text style={styles.summaryPayableSubtext}>Total com juros e encargos</Text>
                        </View>
                        <Text style={styles.summaryValuePayable}>
                            {(finalTotalPayable || 0).toLocaleString('pt-MZ')} MT
                        </Text>
                    </View>

                    {/* 6. Regra de Penalização por Atraso */}
                    <View style={styles.overdueRuleCard}>
                        <AlertCircle size={16} color="#b45309" style={{ marginRight: 8, marginTop: 1 }} />
                        <Text style={styles.overdueRuleText}>
                            <Text style={{ fontWeight: '800' }}>Regra de Atraso:</Text> Caso o pagamento não seja realizado até <Text style={{ fontWeight: '700' }}>{dueDateFormatted}</Text>, será cobrada uma taxa de <Text style={{ fontWeight: '800', color: '#b45309' }}>100 MT diários</Text> por cada dia de atraso até à data de liquidação.
                        </Text>
                    </View>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Método de Recebimento</Text>

                    <PaymentOption
                        id="mpesa"
                        title="M-Pesa"
                        color="#ef4444"
                        icon={<Smartphone size={24} color="#ef4444" />}
                    />

                    <PaymentOption
                        id="emola"
                        title="e-Mola"
                        color="#f59e0b"
                        icon={<Smartphone size={24} color="#f59e0b" />}
                    />

                    <PaymentOption
                        id="mkesh"
                        title="mKesh"
                        color="#10b981"
                        icon={<Smartphone size={24} color="#10b981" />}
                    />

                    <PaymentOption
                        id="visa"
                        title="Cartão VISA"
                        color="#6366f1"
                        icon={<CreditCard size={24} color="#6366f1" />}
                    />

                    <PaymentOption
                        id="bank_transfer"
                        title="Transferência Bancária / NIB"
                        color="#3b82f6"
                        icon={<CreditCard size={24} color="#3b82f6" />}
                    />

                    {disbursementMethod === 'mpesa' && (
                        <View
                            style={{
                                backgroundColor: '#fef2f2',
                                borderWidth: 1,
                                borderColor: '#fecaca',
                                borderRadius: 12,
                                padding: 12,
                                marginBottom: 14,
                                flexDirection: 'row',
                                alignItems: 'flex-start',
                                gap: 8,
                            }}
                        >
                            <CheckCircle size={16} color="#dc2626" style={{ marginTop: 2 }} />
                            <Text style={{ flex: 1, fontSize: 12.5, color: '#991b1b', lineHeight: 18 }}>
                                A sua preferência M-Pesa será guardada para envio directo para a sua carteira móvel assim que o desembolso for autorizado.
                            </Text>
                        </View>
                    )}

                    <View style={styles.inputContainer}>
                        <Text style={styles.inputLabel}>
                            {disbursementMethod === 'visa'
                                ? 'Número do Cartão VISA / Conta'
                                : disbursementMethod === 'bank_transfer'
                                    ? 'Número da Conta / NIB / IBAN'
                                    : `Número de Telemóvel (${disbursementMethod === 'emola' ? '86/87' : disbursementMethod === 'mkesh' ? '82/83' : '84/85'})`}
                        </Text>
                        <View style={styles.inputWrapper}>
                            <TextInput
                                style={styles.input}
                                placeholder={
                                    disbursementMethod === 'visa'
                                        ? '4000 0000 0000 0000'
                                        : disbursementMethod === 'bank_transfer'
                                            ? '0000 0000 0000 0000'
                                            : disbursementMethod === 'emola'
                                                ? '860000000 ou 870000000'
                                                : disbursementMethod === 'mkesh'
                                                    ? '820000000 ou 830000000'
                                                    : '840000000 ou 850000000'
                                }
                                keyboardType={disbursementMethod === 'bank_transfer' ? 'default' : 'phone-pad'}
                                value={accountNumber}
                                onChangeText={(text) => {
                                    setAccountNumber(text);
                                    setError(null);
                                }}
                                placeholderTextColor="#94a3b8"
                            />
                        </View>
                    </View>
                </View>

                {/* Section: Collateral / Garantia */}
                <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Shield size={22} color="#2563eb" style={{ marginRight: 8 }} />
                            <Text style={styles.sectionTitle}>Garantia do Crédito</Text>
                        </View>
                        <TouchableOpacity
                            style={[styles.toggleBtn, includeCollateral ? styles.toggleBtnActive : styles.toggleBtnInactive]}
                            onPress={() => setIncludeCollateral(!includeCollateral)}
                            activeOpacity={0.8}
                        >
                            <Text style={[styles.toggleBtnText, includeCollateral ? styles.toggleBtnTextActive : styles.toggleBtnTextInactive]}>
                                {includeCollateral ? 'Remover' : '+ Adicionar'}
                            </Text>
                        </TouchableOpacity>
                    </View>

                    {includeCollateral && (
                        <View style={styles.collateralCard}>
                            <Text style={styles.inputLabel}>Tipo de Garantia</Text>
                            <View style={styles.typeGrid}>
                                {collateralOptions.map((opt) => {
                                    const isSelected = collateralType === opt.id;
                                    return (
                                        <TouchableOpacity
                                            key={opt.id}
                                            style={[styles.typeChip, isSelected && styles.typeChipSelected]}
                                            onPress={() => setCollateralType(opt.id)}
                                            activeOpacity={0.7}
                                        >
                                            <Text style={[styles.typeChipText, isSelected && styles.typeChipTextSelected]}>
                                                {opt.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            {collateralType === 'other' && (
                                <View style={styles.inputContainer}>
                                    <Text style={styles.inputLabel}>Especificar Garantia *</Text>
                                    <View style={styles.inputWrapper}>
                                        <TextInput
                                            style={styles.input}
                                            placeholder="Qual é a garantia?"
                                            value={customType}
                                            onChangeText={setCustomType}
                                            placeholderTextColor="#94a3b8"
                                        />
                                    </View>
                                </View>
                            )}

                            <View style={styles.inputContainer}>
                                <Text style={styles.inputLabel}>Descrição da Garantia</Text>
                                <View style={styles.inputWrapper}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Detalhes (marca, modelo, estado, etc.)"
                                        value={collateralDescription}
                                        onChangeText={setCollateralDescription}
                                        placeholderTextColor="#94a3b8"
                                    />
                                </View>
                            </View>

                            <View style={styles.inputContainer}>
                                <Text style={styles.inputLabel}>Valor Estimado (MT)</Text>
                                <View style={styles.inputWrapper}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Ex: 15000"
                                        keyboardType="numeric"
                                        value={collateralValue}
                                        onChangeText={setCollateralValue}
                                        placeholderTextColor="#94a3b8"
                                    />
                                </View>
                            </View>

                            {/* Collateral Photos */}
                            <View style={{ marginTop: 16 }}>
                                <Text style={styles.inputLabel}>Fotos da Garantia</Text>

                                <View style={styles.photoGrid}>
                                    {collateralPhotos.map((photoUrl, index) => (
                                        <View key={index} style={styles.photoItem}>
                                            <Image
                                                source={{ uri: getFullImageUrl(photoUrl) }}
                                                style={styles.photoThumb}
                                            />
                                            <TouchableOpacity
                                                style={styles.removePhotoBtn}
                                                onPress={() => handleRemovePhoto(index)}
                                            >
                                                <X size={12} color="#fff" />
                                            </TouchableOpacity>
                                        </View>
                                    ))}

                                    <TouchableOpacity
                                        style={styles.addPhotoBtn}
                                        onPress={handlePickCollateralPhoto}
                                        disabled={uploadingPhoto}
                                        activeOpacity={0.7}
                                    >
                                        {uploadingPhoto ? (
                                            <ActivityIndicator size="small" color="#2563eb" />
                                        ) : (
                                            <>
                                                <Camera size={24} color="#2563eb" />
                                                <Text style={styles.addPhotoText}>+ Foto</Text>
                                            </>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    )}
                </View>

                {error && (
                    <View style={styles.errorContainer}>
                        <AlertCircle size={20} color="#ef4444" style={styles.errorIcon} />
                        <Text style={styles.errorText}>{error}</Text>
                    </View>
                )}

                {isPendingAnalysis && (
                    <View style={styles.analysisNoticeCard}>
                        <View style={styles.analysisNoticeHeader}>
                            <Clock size={18} color="#d97706" />
                            <Text style={styles.analysisNoticeTitle}>Documentação em Análise</Text>
                        </View>
                        <Text style={styles.analysisNoticeBody}>
                            Os seus documentos e dados foram submetidos e encontram-se sob análise da instituição. O botão de confirmação será desbloqueado assim que a validação for concluída.
                        </Text>
                    </View>
                )}

                <TouchableOpacity
                    style={[
                        styles.submitButton,
                        isPendingAnalysis && styles.submitButtonDisabled,
                        loading && { opacity: 0.7 }
                    ]}
                    onPress={handleSubmit}
                    disabled={loading || isPendingAnalysis}
                    activeOpacity={isPendingAnalysis ? 1 : 0.8}
                >
                    {loading ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <View style={styles.submitBtnContent}>
                            {isPendingAnalysis && <Clock size={18} color="#ffffff" style={{ marginRight: 8 }} />}
                            <Text style={styles.submitBtnText}>Confirmar e Solicitar Dinheiro</Text>
                        </View>
                    )}
                </TouchableOpacity>
            </ScrollView>

            {/* Premium Success Modal */}
            <Modal visible={showSuccessModal} animationType="fade" transparent={true}>
                <View style={styles.modalOverlay}>
                    <View style={styles.successModalCard}>
                        <View style={styles.successIconWrapper}>
                            <CheckCircle size={48} color="#10b981" />
                        </View>
                        <Text style={styles.modalTitle}>Pedido Enviado!</Text>
                        <Text style={styles.modalSubtitle}>
                            A sua solicitação de crédito foi enviada com sucesso e encontra-se em análise.
                        </Text>
                        <TouchableOpacity
                            style={styles.modalBtn}
                            activeOpacity={0.8}
                            onPress={() => {
                                setShowSuccessModal(false);
                                navigation.navigate('MainTabs', { screen: 'MyCredits' });
                            }}
                        >
                            <Text style={styles.modalBtnText}>Acompanhar Pedido</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f4f7fb' },
    scrollContent: { padding: 20, paddingBottom: 60, flexGrow: 1 },
    pageHeader: { marginBottom: 24, marginTop: 10 },
    pageTitle: { fontSize: 28, fontWeight: '800', color: '#1e293b', letterSpacing: -0.5 },
    pageSubtitle: { fontSize: 15, color: '#64748b', marginTop: 6, lineHeight: 22 },

    summaryCard: {
        backgroundColor: '#ffffff',
        borderRadius: 20,
        padding: 24,
        marginBottom: 32,
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.05,
        shadowRadius: 20,
        elevation: 4,
    },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    summaryLabel: { fontSize: 15, color: '#64748b', fontWeight: '500' },
    summaryValueAmount: { fontSize: 24, fontWeight: '800', color: '#10b981' },
    summaryValueRequested: { fontSize: 18, fontWeight: '700', color: '#1e293b' },
    termBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#eff6ff',
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#dbeafe',
    },
    termBadgeText: { fontSize: 15, fontWeight: '700', color: '#2563eb' },
    summaryRowHighlight: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#f0fdf4',
        marginHorizontal: -12,
        marginBottom: -8,
        marginTop: 4,
        padding: 14,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: '#bbf7d0',
    },
    summaryPayableLabel: { fontSize: 15, fontWeight: '800', color: '#166534' },
    summaryPayableSubtext: { fontSize: 12, color: '#15803d', marginTop: 2 },
    summaryValuePayable: { fontSize: 22, fontWeight: '900', color: '#15803d' },
    summaryValue: { fontSize: 18, fontWeight: '700', color: '#334155' },
    summaryDateValue: { fontSize: 15, fontWeight: '700', color: '#334155' },
    summaryDivider: { height: 1, backgroundColor: '#f1f5f9', marginVertical: 14 },

    overdueRuleCard: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: '#fffbeb',
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#fde68a',
        marginTop: 16,
    },
    overdueRuleText: {
        flex: 1,
        fontSize: 12,
        color: '#92400e',
        lineHeight: 18,
    },

    section: { marginBottom: 32 },
    sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
    sectionTitle: { fontSize: 18, fontWeight: '700', color: '#1e293b' },

    toggleBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 12 },
    toggleBtnInactive: { backgroundColor: '#e0e7ff' },
    toggleBtnActive: { backgroundColor: '#fef2f2' },
    toggleBtnText: { fontSize: 13, fontWeight: '700' },
    toggleBtnTextInactive: { color: '#2563eb' },
    toggleBtnTextActive: { color: '#ef4444' },

    collateralCard: {
        backgroundColor: '#ffffff',
        borderRadius: 20,
        padding: 20,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.03,
        shadowRadius: 10,
        elevation: 2,
    },

    typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
    typeChip: {
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: 20,
        backgroundColor: '#f1f5f9',
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    typeChipSelected: {
        backgroundColor: '#2563eb',
        borderColor: '#2563eb',
    },
    typeChipText: { fontSize: 13, fontWeight: '600', color: '#475569' },
    typeChipTextSelected: { color: '#ffffff' },

    photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
    photoItem: { position: 'relative', width: 70, height: 70, borderRadius: 12, overflow: 'hidden' },
    photoThumb: { width: '100%', height: '100%', borderRadius: 12 },
    removePhotoBtn: {
        position: 'absolute',
        top: 4,
        right: 4,
        backgroundColor: 'rgba(239, 68, 68, 0.9)',
        borderRadius: 10,
        width: 20,
        height: 20,
        justifyContent: 'center',
        alignItems: 'center',
    },
    addPhotoBtn: {
        width: 70,
        height: 70,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: '#2563eb',
        borderStyle: 'dashed',
        backgroundColor: '#eff6ff',
        justifyContent: 'center',
        alignItems: 'center',
    },
    addPhotoText: { fontSize: 11, fontWeight: '700', color: '#2563eb', marginTop: 2 },

    paymentOption: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        borderWidth: 1.5,
        borderColor: '#f1f5f9',
        borderRadius: 12,
        padding: 12,
        marginBottom: 10,
    },
    iconContainer: {
        width: 40,
        height: 40,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    optionTitle: { flex: 1, fontSize: 16, fontWeight: '600', color: '#475569' },
    checkIcon: { marginLeft: 'auto' },

    inputContainer: { marginTop: 14 },
    inputLabel: { fontSize: 14, fontWeight: '600', color: '#475569', marginBottom: 6, marginLeft: 4 },
    inputWrapper: {
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 14,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.02,
        shadowRadius: 6,
        elevation: 1,
    },
    input: { padding: 14, fontSize: 15, fontWeight: '600', color: '#1e293b' },

    submitButton: {
        backgroundColor: '#2563eb',
        padding: 18,
        borderRadius: 16,
        alignItems: 'center',
        shadowColor: '#2563eb',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.3,
        shadowRadius: 16,
        elevation: 6,
        marginTop: 8
    },
    submitButtonDisabled: {
        opacity: 0.5,
        shadowOpacity: 0.05,
        elevation: 1,
    },
    submitBtnContent: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    submitBtnText: { color: '#ffffff', fontSize: 17, fontWeight: 'bold', letterSpacing: 0.5 },

    analysisNoticeCard: {
        backgroundColor: '#fffbeb',
        borderRadius: 14,
        padding: 14,
        borderWidth: 1,
        borderColor: '#fde68a',
        marginBottom: 14,
        marginTop: 4,
    },
    analysisNoticeHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 6,
    },
    analysisNoticeTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#b45309',
        marginLeft: 8,
    },
    analysisNoticeBody: {
        fontSize: 13,
        color: '#92400e',
        lineHeight: 19,
    },

    errorContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#fef2f2',
        borderWidth: 1,
        borderColor: '#fecaca',
        borderRadius: 12,
        padding: 14,
        marginBottom: 16,
        shadowColor: '#ef4444',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
        elevation: 1,
    },
    errorIcon: { marginRight: 8 },
    errorText: { flex: 1, color: '#ef4444', fontSize: 14, fontWeight: '600' },

    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.7)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    successModalCard: {
        backgroundColor: '#ffffff',
        borderRadius: 28,
        padding: 32,
        width: '100%',
        maxWidth: 340,
        alignItems: 'center',
        shadowColor: '#10b981',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.15,
        shadowRadius: 30,
        elevation: 15,
    },
    successIconWrapper: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: '#dcfce7',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 20,
    },
    modalTitle: {
        fontSize: 24,
        fontWeight: '900',
        color: '#1e293b',
        marginBottom: 12,
        textAlign: 'center',
    },
    modalSubtitle: {
        fontSize: 15,
        color: '#64748b',
        textAlign: 'center',
        lineHeight: 22,
        marginBottom: 28,
    },
    modalBtn: {
        backgroundColor: '#10b981',
        width: '100%',
        paddingVertical: 16,
        borderRadius: 16,
        alignItems: 'center',
        shadowColor: '#10b981',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
    },
    modalBtnText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '800',
    },
});
