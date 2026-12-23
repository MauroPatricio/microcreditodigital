import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image, ActivityIndicator, Modal, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import api from '../../services/api';
import { useAlert } from '../../context/AlertContext';
import { useAuth } from '../../context/AuthContext';
import { appendFileToFormData, getMultipartRequestConfig } from '../../utils/webUpload';
import { ocrService } from '../../services';
import SecureDocumentImage from '../../components/SecureDocumentImage';

const REQUIRED_DOC_TYPES = [
    { type: 'identity_card', label: 'Bilhete de Identidade', icon: 'file-text' },
    { type: 'nuit', label: 'NUIT', icon: 'hash' },
    { type: 'residence_proof', label: 'Comprovativo de Residência', icon: 'home' },
    { type: 'income_proof', label: 'Extrato Bancário (3 Meses)', icon: 'file-text', isPdfAllowed: true },
    { type: 'selfie', label: 'Selfie de Verificação', icon: 'camera' },
];

const DocumentCenter = ({ navigation }) => {
    const [documents, setDocuments] = useState(
        REQUIRED_DOC_TYPES.map(item => ({
            ...item,
            status: 'pending', // 'pending' | 'uploaded' | 'verified' | 'rejected'
            file: null,
            fileName: null,
            mimeType: null,
            remoteUrl: null,
            rejectionReason: null,
            id: null
        }))
    );
    const [uploadingIndex, setUploadingIndex] = useState(null);
    const [fetching, setFetching] = useState(true);
    const [cameraVisible, setCameraVisible] = useState(false);
    const [permission, requestPermission] = useCameraPermissions();
    const cameraRef = useRef(null);

    // Modal de seleção de tipo de arquivo
    const [pickerModalVisible, setPickerModalVisible] = useState(false);
    const [activeDocIndex, setActiveDocIndex] = useState(null);
    const [isAccountVerified, setIsAccountVerified] = useState(false);
    const [identityVerification, setIdentityVerification] = useState(null);
    const [ocrPreviews, setOcrPreviews] = useState({});
    const { showAlert } = useAlert();
    const { updateUser } = useAuth();

    const triggerDocOcrPreview = async (docType, asset) => {
        if (!['identity_card', 'nuit'].includes(docType) || !asset?.uri) return;
        setOcrPreviews((prev) => ({ ...prev, [docType]: { loading: true, result: null } }));
        try {
            const targetType = docType === 'nuit' ? 'nuit' : 'identity';
            const res = await ocrService.extractDocumentOcr(
                {
                    uri: asset.uri,
                    rawFile: asset.file || null,
                    fileName: asset.fileName || `doc_${docType}.jpg`,
                    mimeType: asset.mimeType || asset.file?.type || 'image/jpeg',
                },
                targetType
            );
            setOcrPreviews((prev) => ({ ...prev, [docType]: { loading: false, result: res } }));
        } catch {
            setOcrPreviews((prev) => ({ ...prev, [docType]: { loading: false, result: null } }));
        }
    };

    useEffect(() => {
        fetchDocs();
    }, []);

    const fetchDocs = async () => {
        try {
            const res = await api.get('/auth/me'); 
            const user = res.data?.data?.user || res.data?.data || {};
            setIsAccountVerified(Boolean(user.isVerified));
            setIdentityVerification(user.identityVerification || null);
            const userDocs = user.documents || res.data?.documents || [];

            setDocuments(prevDocs => prevDocs.map(doc => {
                const matchingDocs = userDocs.filter(d => d && d.type === doc.type);
                const found = matchingDocs.length > 0 ? matchingDocs[matchingDocs.length - 1] : null;

                if (found) {
                    const isVerified = Boolean(found.isVerified);
                    const isRejected = Boolean(found.rejectionReason);
                    return {
                        ...doc,
                        status: isVerified ? 'verified' : (isRejected ? 'rejected' : 'uploaded'),
                        rejectionReason: found.rejectionReason,
                        id: found._id,
                        remoteUrl: found.fileUrl,
                        fileName: found.fileName,
                        file: null // Limpar ficheiro local já enviado
                    };
                }
                return {
                    ...doc,
                    // Se não tiver ficheiro no servidor nem ficheiro local pendente
                    status: doc.file ? 'pending' : 'pending'
                };
            }));
        } catch (error) {
            console.error('Erro ao buscar documentos:', error);
        } finally {
            setFetching(false);
        }
    };

    const pickWebCameraFile = (captureMode = 'environment') => new Promise((resolve) => {
        if (typeof document === 'undefined') return resolve(null);
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.setAttribute('capture', captureMode);
        input.style.display = 'none';
        let settled = false;
        const done = (val) => {
            if (settled) return;
            settled = true;
            if (input.parentNode) input.parentNode.removeChild(input);
            resolve(val);
        };
        input.onchange = () => {
            const file = input.files?.[0];
            if (!file) return done(null);
            const uri = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(file) : '';
            done({
                uri,
                rawFile: file,
                fileName: file.name || `camera_${Date.now()}.jpg`,
                mimeType: file.type || 'image/jpeg',
            });
        };
        input.oncancel = () => done(null);
        document.body.appendChild(input);
        input.click();
    });

    const takeSelfie = async () => {
        if (Platform.OS === 'web') {
            try {
                let picked = await pickWebCameraFile('user');
                if (!picked) {
                    const result = await ImagePicker.launchImageLibraryAsync({
                        mediaTypes: ImagePicker.MediaTypeOptions ? ImagePicker.MediaTypeOptions.Images : 'Images',
                        quality: 0.8,
                    });
                    if (!result.canceled && result.assets?.[0]) {
                        const asset = result.assets[0];
                        picked = {
                            uri: asset.uri,
                            rawFile: asset.file || null,
                            fileName: asset.fileName || 'selfie.jpg',
                            mimeType: asset.mimeType || asset.file?.type || 'image/jpeg',
                        };
                    }
                }
                if (picked) {
                    const newDocs = [...documents];
                    const selfieIndex = documents.findIndex(d => d.type === 'selfie');
                    if (selfieIndex !== -1) {
                        newDocs[selfieIndex].file = picked.uri;
                        newDocs[selfieIndex].rawFile = picked.rawFile;
                        newDocs[selfieIndex].fileName = picked.fileName || 'selfie.jpg';
                        newDocs[selfieIndex].mimeType = picked.mimeType || 'image/jpeg';
                        newDocs[selfieIndex].status = 'pending';
                        setDocuments(newDocs);
                    }
                }
            } catch (e) {
                console.error('Erro ao selecionar selfie na Web:', e);
                showAlert('Erro', 'Não foi possível capturar a foto do cliente.');
            }
            return;
        }

        if (!permission?.granted) {
            const result = await requestPermission();
            if (!result.granted) return showAlert('Permissão', 'Acesso à câmara é necessário para tirar a selfie de validação.');
        }
        setCameraVisible(true);
    };

    const captureSelfiePhoto = async () => {
        if (cameraRef.current) {
            const photo = await cameraRef.current.takePictureAsync({ quality: 0.7 });
            const newDocs = [...documents];
            const selfieIndex = documents.findIndex(d => d.type === 'selfie');
            newDocs[selfieIndex].file = photo.uri;
            newDocs[selfieIndex].rawFile = null;
            newDocs[selfieIndex].fileName = 'selfie.jpg';
            newDocs[selfieIndex].mimeType = 'image/jpeg';
            newDocs[selfieIndex].status = 'pending';
            setDocuments(newDocs);
            setCameraVisible(false);
        }
    };

    const pickImage = async (index) => {
        if (documents[index].type === 'selfie') {
            return takeSelfie();
        }
        setActiveDocIndex(index);
        setPickerModalVisible(true);
    };

    const openCameraForDocument = async (index) => {
        setPickerModalVisible(false);
        if (index === null || index === undefined || !documents[index]) return;
        try {
            let asset = null;
            if (Platform.OS === 'web') {
                const picked = await pickWebCameraFile('environment');
                if (picked) {
                    asset = {
                        uri: picked.uri,
                        file: picked.rawFile,
                        fileName: picked.fileName,
                        mimeType: picked.mimeType,
                    };
                }
            } else {
                const { status } = await ImagePicker.requestCameraPermissionsAsync();
                if (status !== 'granted') {
                    return showAlert('Permissão', 'Autorize o acesso à câmara para fotografar o documento.');
                }
                const result = await ImagePicker.launchCameraAsync({
                    mediaTypes: ['images'],
                    allowsEditing: true,
                    quality: 0.85,
                });
                if (!result.canceled && result.assets?.[0]) {
                    asset = result.assets[0];
                }
            }

            if (asset) {
                const newDocs = [...documents];
                newDocs[index].file = asset.uri;
                newDocs[index].rawFile = asset.file || null;
                newDocs[index].fileName = asset.fileName || `doc_${newDocs[index].type}.jpg`;
                newDocs[index].mimeType = asset.mimeType || asset.file?.type || 'image/jpeg';
                newDocs[index].status = 'pending';
                setDocuments(newDocs);
                triggerDocOcrPreview(newDocs[index].type, asset);
            }
        } catch (err) {
            console.error('Erro ao fotografar documento:', err);
            showAlert('Erro', 'Não foi possível capturar a fotografia do documento.');
        }
    };

    const openImagePicker = async (index) => {
        setPickerModalVisible(false);
        let result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            allowsEditing: true,
            quality: 0.7,
        });

        if (!result.canceled && result.assets?.[0]) {
            const asset = result.assets[0];
            const newDocs = [...documents];
            newDocs[index].file = asset.uri;
            newDocs[index].rawFile = asset.file || null;
            newDocs[index].fileName = asset.fileName || `doc_${newDocs[index].type}.jpg`;
            newDocs[index].mimeType = asset.mimeType || asset.file?.type || 'image/jpeg';
            newDocs[index].status = 'pending';
            setDocuments(newDocs);
            triggerDocOcrPreview(newDocs[index].type, asset);
        }
    };

    const openDocumentPicker = async (index) => {
        setPickerModalVisible(false);
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: 'application/pdf',
                copyToCacheDirectory: true
            });

            if (!result.canceled && result.assets && result.assets.length > 0) {
                const asset = result.assets[0];
                const newDocs = [...documents];
                newDocs[index].file = asset.uri;
                newDocs[index].rawFile = asset.file || null;
                newDocs[index].fileName = asset.name || `doc_${newDocs[index].type}.pdf`;
                newDocs[index].mimeType = asset.mimeType || asset.file?.type || 'application/pdf';
                newDocs[index].status = 'pending';
                setDocuments(newDocs);
            }
        } catch (error) {
            console.error('Erro ao escolher PDF:', error);
        }
    };

    const cancelPickedFile = (index) => {
        const newDocs = [...documents];
        const docType = newDocs[index].type;
        newDocs[index].file = null;
        newDocs[index].rawFile = null;
        newDocs[index].fileName = null;
        newDocs[index].mimeType = null;
        // Restaurar status com base se já existia remoteUrl
        newDocs[index].status = newDocs[index].remoteUrl ? 'uploaded' : 'pending';
        setDocuments(newDocs);
        setOcrPreviews((prev) => {
            const copy = { ...prev };
            delete copy[docType];
            return copy;
        });
    };

    const uploadDoc = async (doc, index) => {
        if (!doc.file && !doc.rawFile) return;

        setUploadingIndex(index);
        try {
            // Capturar localização (protegida contra recusa/erro na Web)
            let locationData = null;
            try {
                const { status } = await Location.requestForegroundPermissionsAsync();
                if (status === 'granted') {
                    const loc = await Location.getCurrentPositionAsync({});
                    locationData = JSON.stringify({
                        lat: loc.coords.latitude,
                        lng: loc.coords.longitude,
                        accuracy: loc.coords.accuracy
                    });
                }
            } catch (locError) {
                console.warn('Localização indisponível no upload:', locError?.message || locError);
            }

            const formData = new FormData();
            await appendFileToFormData(
                formData,
                'document',
                {
                    uri: doc.file,
                    rawFile: doc.rawFile,
                    name: doc.fileName,
                    type: doc.mimeType,
                },
                `doc_${doc.type}.jpg`,
                doc.mimeType || 'image/jpeg'
            );
            formData.append('type', doc.type);
            if (locationData) {
                formData.append('location', locationData);
            }

            await api.post('/clients/documents/me', formData, getMultipartRequestConfig());

            // Atualiza status localmente para 'uploaded' e limpa file local
            const newDocs = [...documents];
            newDocs[index].status = 'uploaded';
            newDocs[index].file = null;
            newDocs[index].rawFile = null;
            setDocuments(newDocs);

            showAlert('Sucesso', 'Documento submetido para análise!');
            
            // Sincronizar contexto de autenticação e lista de docs
            if (updateUser) {
                await updateUser();
            }
            await fetchDocs();
        } catch (error) {
            showAlert('Erro', error.response?.data?.message || 'Não foi possível enviar o documento.');
            console.error(error);
        } finally {
            setUploadingIndex(null);
        }
    };

    const submittedCount = documents.filter(d => d.status === 'uploaded' || d.status === 'verified').length;
    const allSubmitted = submittedCount === documents.length;
    const identityDocIndex = documents.findIndex(d => d.type === 'identity_card');
    const selfieDocIndex = documents.findIndex(d => d.type === 'selfie');
    const identityDocItem = identityDocIndex !== -1 ? documents[identityDocIndex] : null;
    const selfieDocItem = selfieDocIndex !== -1 ? documents[selfieDocIndex] : null;

    if (fetching) {
        return (
            <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator size="large" color="#2563eb" />
                <Text style={{ marginTop: 12, color: '#64748b', fontWeight: '600' }}>A carregar documentos...</Text>
            </View>
        );
    }

    return (
        <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
            <View style={styles.header}>
                <Text style={styles.title}>Centro de Documentação</Text>
                <Text style={styles.subtitle}>Gerencie os documentos para a aprovação e simulação do seu crédito.</Text>
            </View>

            {/* Banner de Progresso e Desbloqueio da Simulação */}
            <View style={styles.progressContainer}>
                {isAccountVerified ? (
                    <View style={[styles.allSubmittedCard, { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' }]}>
                        <View style={[styles.allSubmittedIconBox, { backgroundColor: '#d1fae5' }]}>
                            <Feather name="shield" size={24} color="#059669" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.allSubmittedTitle, { color: '#065f46' }]}>Conta e Documentos Verificados!</Text>
                            <Text style={[styles.allSubmittedSubtitle, { color: '#047857' }]}>
                                A sua documentação foi analisada e validada com sucesso pela instituição de crédito. A sua conta está totalmente verificada e ativa.
                            </Text>
                            {navigation && (
                                <TouchableOpacity 
                                    style={[styles.goToSimBtn, { backgroundColor: '#059669' }]}
                                    onPress={() => {
                                        try {
                                            navigation.navigate('MainTabs', { screen: 'CreditSimulator' });
                                        } catch {
                                            navigation.navigate('CreditSimulator');
                                        }
                                    }}
                                    activeOpacity={0.8}
                                >
                                    <Text style={styles.goToSimBtnText}>Fazer Simulação de Crédito</Text>
                                    <Feather name="arrow-right" size={16} color="#ffffff" />
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                ) : allSubmitted ? (
                    <View style={[styles.allSubmittedCard, { backgroundColor: '#fffbeb', borderColor: '#fde68a' }]}>
                        <View style={[styles.allSubmittedIconBox, { backgroundColor: '#fef3c7' }]}>
                            <Feather name="clock" size={24} color="#d97706" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.allSubmittedTitle, { color: '#92400e' }]}>Documentação Submetida em Análise</Text>
                            <Text style={[styles.allSubmittedSubtitle, { color: '#78350f' }]}>
                                Todos os documentos foram submetidos. A sua conta só ficará verificada após a validação da instituição de crédito.
                            </Text>
                            {navigation && (
                                <TouchableOpacity 
                                    style={styles.goToSimBtn}
                                    onPress={() => {
                                        try {
                                            navigation.navigate('MainTabs', { screen: 'CreditSimulator' });
                                        } catch {
                                            navigation.navigate('CreditSimulator');
                                        }
                                    }}
                                    activeOpacity={0.8}
                                >
                                    <Text style={styles.goToSimBtnText}>Ir para Simulação de Crédito</Text>
                                    <Feather name="arrow-right" size={16} color="#ffffff" />
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                ) : (
                    <View style={styles.progressCard}>
                        <View style={styles.progressHeaderRow}>
                            <View style={styles.progressIconBox}>
                                <Feather name="lock" size={20} color="#2563eb" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.progressTitle}>Verificação de Conta</Text>
                                <Text style={styles.progressSubtitle}>
                                    Submeta todos os 5 documentos obrigatórios para que a instituição de crédito possa validar a sua conta.
                                </Text>
                            </View>
                        </View>
                        <View style={styles.progressBarWrapper}>
                            <View style={styles.progressBarTrack}>
                                <View style={[styles.progressBarFill, { width: `${(submittedCount / documents.length) * 100}%` }]} />
                            </View>
                            <Text style={styles.progressCounterText}>{submittedCount} de {documents.length} submetidos</Text>
                        </View>
                    </View>
                )}
            </View>

            {/* Cartão de Validação Visual: Foto do Documento (BI) ↔ Foto do Cliente (Selfie) */}
            {identityDocItem && selfieDocItem && (
                <View style={styles.identityPairCard}>
                    <View style={styles.identityPairHeader}>
                        <Feather name="shield" size={18} color="#1d4ed8" />
                        <Text style={styles.identityPairTitle}>Validação Visual (BI ↔ Foto do Cliente)</Text>
                    </View>
                    <Text style={styles.identityPairSubtitle}>
                        Envie a foto do seu Bilhete de Identidade e tire uma selfie nítida. A equipa compara as duas fotos para validar a sua conta.
                    </Text>
                    {identityVerification?.status === 'mismatch' && (
                        <View style={{
                            marginBottom: 12,
                            padding: 10,
                            borderRadius: 10,
                            backgroundColor: '#fef2f2',
                            borderWidth: 1,
                            borderColor: '#ef4444'
                        }}>
                            <Text style={{ fontSize: 12, fontWeight: '800', color: '#991b1b' }}>
                                Não Elegível para Crédito — Fotos Divergentes
                            </Text>
                            <Text style={{ fontSize: 11.5, color: '#7f1d1d', marginTop: 2, lineHeight: 16 }}>
                                {identityVerification.mismatchReason || 'A foto do BI e a sua selfie não coincidem. Tire novas fotos válidas e reenvie ambos os documentos.'}
                            </Text>
                        </View>
                    )}
                    <View style={styles.identityPairRow}>
                        {/* Slot BI */}
                        <TouchableOpacity
                            style={[
                                styles.identitySlot,
                                identityDocItem.status === 'verified' && { borderColor: '#10b981' },
                                identityDocItem.status === 'rejected' && { borderColor: '#ef4444' }
                            ]}
                            onPress={() => pickImage(identityDocIndex)}
                            activeOpacity={0.85}
                        >
                            {identityDocItem.file ? (
                                <Image source={{ uri: identityDocItem.file }} style={styles.identitySlotImg} />
                            ) : identityDocItem.id ? (
                                <SecureDocumentImage
                                    documentId={identityDocItem.id}
                                    style={styles.identitySlotImg}
                                    showLoader
                                    fallback={
                                        <View style={styles.identitySlotEmpty}>
                                            <Feather name="credit-card" size={26} color="#2563eb" />
                                            <Text style={styles.identitySlotEmptyText}>BI enviado</Text>
                                        </View>
                                    }
                                />
                            ) : (
                                <View style={styles.identitySlotEmpty}>
                                    <Feather name="credit-card" size={26} color="#2563eb" />
                                    <Text style={styles.identitySlotEmptyText}>Fotografar BI</Text>
                                </View>
                            )}
                            <View style={styles.identitySlotFooter}>
                                <Text style={styles.identitySlotLabel}>1. Foto do BI</Text>
                                <Text style={[styles.identitySlotStatus, { color: getStatusColor(identityDocItem.status) }]}>
                                    {getStatusLabel(identityDocItem.status)}
                                </Text>
                            </View>
                        </TouchableOpacity>

                        {/* Slot Selfie */}
                        <TouchableOpacity
                            style={[
                                styles.identitySlot,
                                selfieDocItem.status === 'verified' && { borderColor: '#10b981' },
                                selfieDocItem.status === 'rejected' && { borderColor: '#ef4444' }
                            ]}
                            onPress={() => takeSelfie()}
                            activeOpacity={0.85}
                        >
                            {selfieDocItem.file ? (
                                <Image source={{ uri: selfieDocItem.file }} style={styles.identitySlotImg} />
                            ) : selfieDocItem.id ? (
                                <SecureDocumentImage
                                    documentId={selfieDocItem.id}
                                    style={styles.identitySlotImg}
                                    showLoader
                                    fallback={
                                        <View style={styles.identitySlotEmpty}>
                                            <Feather name="user" size={26} color="#2563eb" />
                                            <Text style={styles.identitySlotEmptyText}>Selfie enviada</Text>
                                        </View>
                                    }
                                />
                            ) : (
                                <View style={styles.identitySlotEmpty}>
                                    <Feather name="camera" size={26} color="#2563eb" />
                                    <Text style={styles.identitySlotEmptyText}>Tirar Selfie</Text>
                                </View>
                            )}
                            <View style={styles.identitySlotFooter}>
                                <Text style={styles.identitySlotLabel}>2. Foto do Cliente</Text>
                                <Text style={[styles.identitySlotStatus, { color: getStatusColor(selfieDocItem.status) }]}>
                                    {getStatusLabel(selfieDocItem.status)}
                                </Text>
                            </View>
                        </TouchableOpacity>
                    </View>
                </View>
            )}

            <View style={styles.docList}>
                {documents.map((doc, index) => {
                    const isUploading = uploadingIndex === index;
                    const hasLocalFile = Boolean(doc.file);

                    return (
                        <View key={doc.type} style={[styles.docCard, doc.status === 'rejected' && styles.rejectedCard]}>
                            <View style={styles.docHeader}>
                                <View style={[styles.iconBox, { backgroundColor: getStatusColor(doc.status, true) }]}>
                                    <Feather
                                        name={doc.type === 'selfie' ? 'camera' : (doc.type === 'residence_proof' ? 'home' : 'file-text')}
                                        size={20}
                                        color={getStatusColor(doc.status)}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.docLabel}>{doc.label}</Text>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                        <View style={[styles.statusDot, { backgroundColor: getStatusColor(doc.status) }]} />
                                        <Text style={[styles.statusText, { color: getStatusColor(doc.status) }]}>
                                            {getStatusLabel(doc.status)}
                                        </Text>
                                    </View>
                                </View>
                            </View>

                            {/* Alerta de Rejeição */}
                            {doc.status === 'rejected' && (
                                <View style={styles.rejectionBox}>
                                    <Feather name="alert-circle" size={15} color="#dc2626" />
                                    <Text style={styles.rejectionText}>{doc.rejectionReason || 'Documento ilegível ou inválido. Por favor, submeta um novo.'}</Text>
                                </View>
                            )}

                            {/* Área de Ação */}
                            <View style={styles.actionArea}>
                                {hasLocalFile ? (
                                    /* Ficheiro Local Selecionado (Pronto para Submeter) */
                                    <View style={styles.previewBox}>
                                        <View style={styles.previewInfoRow}>
                                            {doc.mimeType === 'application/pdf' ? (
                                                <View style={[styles.preview, { justifyContent: 'center', alignItems: 'center', backgroundColor: '#e2e8f0' }]}>
                                                    <Feather name="file-text" size={26} color="#475569" />
                                                </View>
                                            ) : (
                                                <Image source={{ uri: doc.file }} style={styles.preview} />
                                            )}
                                            <View style={{ flex: 1, marginLeft: 12 }}>
                                                <Text style={styles.selectedFileText} numberOfLines={1}>{doc.fileName || 'Ficheiro selecionado'}</Text>
                                                <Text style={styles.readyToSubmitHint}>Pronto para envio</Text>
                                            </View>
                                            <TouchableOpacity 
                                                onPress={() => cancelPickedFile(index)} 
                                                style={styles.cancelFileBtn}
                                                disabled={isUploading}
                                            >
                                                <Feather name="x" size={18} color="#94a3b8" />
                                            </TouchableOpacity>
                                        </View>

                                        {ocrPreviews[doc.type] && (
                                            <View style={[
                                                styles.ocrPreviewStrip,
                                                ocrPreviews[doc.type].result?.fields?.isExpired && { backgroundColor: '#fef2f2', borderColor: '#fecaca' }
                                            ]}>
                                                {ocrPreviews[doc.type].loading ? (
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                        <ActivityIndicator size="small" color="#2563eb" />
                                                        <Text style={styles.ocrPreviewText}>A verificar documento com OCR...</Text>
                                                    </View>
                                                ) : ocrPreviews[doc.type].result ? (
                                                    <View>
                                                        <Text style={styles.ocrPreviewTitle}>
                                                            OCR: {ocrPreviews[doc.type].result.engineLabel}
                                                        </Text>
                                                        {ocrPreviews[doc.type].result.fields?.documentNumber ? (
                                                            <Text style={styles.ocrPreviewText}>
                                                                BI detectado: {ocrPreviews[doc.type].result.fields.documentNumber}
                                                                {ocrPreviews[doc.type].result.fields?.expiryDate?.display ? ` • Val: ${ocrPreviews[doc.type].result.fields.expiryDate.display}` : ''}
                                                            </Text>
                                                        ) : null}
                                                        {ocrPreviews[doc.type].result.fields?.nuit ? (
                                                            <Text style={styles.ocrPreviewText}>
                                                                NUIT detectado: {ocrPreviews[doc.type].result.fields.nuit}
                                                            </Text>
                                                        ) : null}
                                                        {ocrPreviews[doc.type].result.warnings?.map((w, wi) => (
                                                            <Text key={wi} style={[styles.ocrPreviewText, { color: ocrPreviews[doc.type].result.fields?.isExpired ? '#b91c1c' : '#92400e', marginTop: 2 }]}>
                                                                • {w}
                                                            </Text>
                                                        ))}
                                                    </View>
                                                ) : null}
                                            </View>
                                        )}

                                        <TouchableOpacity 
                                            onPress={() => uploadDoc(doc, index)} 
                                            disabled={isUploading} 
                                            style={styles.submitBtn}
                                            activeOpacity={0.8}
                                        >
                                            {isUploading ? (
                                                <ActivityIndicator color="#fff" size="small" />
                                            ) : (
                                                <>
                                                    <Feather name="upload-cloud" size={16} color="#fff" />
                                                    <Text style={styles.btnText}>Submeter Documento</Text>
                                                </>
                                            )}
                                        </TouchableOpacity>
                                    </View>
                                ) : doc.status === 'uploaded' ? (
                                    /* DOCUMENTO SUBMETIDO / EM ANÁLISE: Botão passa de Enviar Novo para Em Análise */
                                    <View style={styles.inReviewContainer}>
                                        <View style={styles.inReviewRow}>
                                            <View style={styles.inReviewBadge}>
                                                <Feather name="clock" size={16} color="#d97706" />
                                                <Text style={styles.inReviewBadgeText}>Em Análise</Text>
                                            </View>
                                            <TouchableOpacity 
                                                onPress={() => pickImage(index)} 
                                                style={styles.replaceBtn}
                                                activeOpacity={0.7}
                                            >
                                                <Feather name="refresh-cw" size={13} color="#2563eb" />
                                                <Text style={styles.replaceBtnText}>Substituir</Text>
                                            </TouchableOpacity>
                                        </View>
                                        <Text style={styles.inReviewHintText}>
                                            Documento enviado com sucesso. Encontra-se sob avaliação da equipa.
                                        </Text>
                                    </View>
                                ) : doc.status === 'verified' ? (
                                    /* DOCUMENTO APROVADO */
                                    <View style={styles.verifiedContainer}>
                                        <View style={styles.verifiedBadge}>
                                            <Feather name="check-circle" size={16} color="#059669" />
                                            <Text style={styles.verifiedBadgeText}>Aprovado</Text>
                                        </View>
                                        <Text style={styles.verifiedHintText}>Documento validado com sucesso.</Text>
                                    </View>
                                ) : doc.status === 'rejected' ? (
                                    /* DOCUMENTO REJEITADO: Botão para corrigir */
                                    <TouchableOpacity 
                                        onPress={() => pickImage(index)} 
                                        style={styles.rePickBtn}
                                        activeOpacity={0.8}
                                    >
                                        <Feather name="refresh-cw" size={16} color="#fff" />
                                        <Text style={styles.btnText}>Corrigir e Reenviar</Text>
                                    </TouchableOpacity>
                                ) : (
                                    /* DOCUMENTO PENDENTE: Botão inicial de upload */
                                    <TouchableOpacity 
                                        onPress={() => pickImage(index)} 
                                        style={styles.pickBtn}
                                        activeOpacity={0.8}
                                    >
                                        <Feather name={doc.type === 'selfie' ? 'camera' : 'upload-cloud'} size={18} color="#2563eb" />
                                        <Text style={styles.pickText}>
                                            {doc.type === 'selfie' ? 'Tirar Selfie' : 'Carregar Documento'}
                                        </Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>
                    );
                })}
            </View>

            {/* Selfie Camera Modal */}
            <Modal visible={cameraVisible} animationType="slide">
                <CameraView style={{ flex: 1 }} facing="front" ref={cameraRef}>
                    <View style={styles.cameraOverlay}>
                        <TouchableOpacity onPress={() => setCameraVisible(false)} style={styles.closeCamera}>
                            <Feather name="x" size={28} color="#fff" />
                        </TouchableOpacity>
                        <View style={styles.selfieInstructionBox}>
                            <Text style={styles.selfieInstructionText}>
                                Posicione o seu rosto dentro da moldura para comparação com a foto do BI
                            </Text>
                        </View>
                        <View style={styles.faceGuide} />
                        <View style={styles.cameraControls}>
                            <TouchableOpacity onPress={captureSelfiePhoto} style={styles.captureBtn}>
                                <View style={styles.captureBtnInner} />
                            </TouchableOpacity>
                        </View>
                    </View>
                </CameraView>
            </Modal>

            {/* Premium File Type Picker Modal */}
            <Modal visible={pickerModalVisible} animationType="fade" transparent={true}>
                <View style={styles.modalOverlay}>
                    <View style={styles.premiumModalCard}>
                        <View style={styles.modalHeaderRow}>
                            <Text style={styles.modalTitle}>Tipo de Ficheiro</Text>
                            <TouchableOpacity onPress={() => setPickerModalVisible(false)} style={styles.modalCloseBtn}>
                                <Feather name="x" size={24} color="#94a3b8" />
                            </TouchableOpacity>
                        </View>
                        <Text style={styles.modalSubtitle}>Como pretende carregar este documento?</Text>
                        
                        <View style={styles.modalOptionsContainer}>
                            <TouchableOpacity 
                                style={[styles.premiumOptionCard, { borderColor: '#1d4ed8', backgroundColor: '#eff6ff', marginBottom: 14 }]} 
                                onPress={() => openCameraForDocument(activeDocIndex)}
                                activeOpacity={0.8}
                            >
                                <View style={[styles.optionIconWrapper, { backgroundColor: '#dbeafe' }]}>
                                    <Feather name="camera" size={24} color="#1d4ed8" />
                                </View>
                                <View style={styles.optionTextContainer}>
                                    <Text style={[styles.optionTitle, { color: '#1e3a8a' }]}>Tirar Foto (Câmara)</Text>
                                    <Text style={styles.optionDescription}>Fotografe o documento agora com boa iluminação.</Text>
                                </View>
                                <Feather name="chevron-right" size={20} color="#1d4ed8" />
                            </TouchableOpacity>

                            <TouchableOpacity 
                                style={[styles.premiumOptionCard, { borderColor: '#2563eb', backgroundColor: '#f8fafc' }]} 
                                onPress={() => openImagePicker(activeDocIndex)}
                                activeOpacity={0.8}
                            >
                                <View style={[styles.optionIconWrapper, { backgroundColor: '#dbeafe' }]}>
                                    <Feather name="image" size={24} color="#2563eb" />
                                </View>
                                <View style={styles.optionTextContainer}>
                                    <Text style={[styles.optionTitle, { color: '#1d4ed8' }]}>Galeria (Fotografia)</Text>
                                    <Text style={styles.optionDescription}>Escolha uma imagem guardada no telemóvel.</Text>
                                </View>
                                <Feather name="chevron-right" size={20} color="#2563eb" />
                            </TouchableOpacity>

                            {activeDocIndex !== null && documents[activeDocIndex]?.isPdfAllowed && (
                                <TouchableOpacity 
                                    style={[styles.premiumOptionCard, { borderColor: '#10b981', backgroundColor: '#f0fdf4', marginTop: 14 }]} 
                                    onPress={() => openDocumentPicker(activeDocIndex)}
                                    activeOpacity={0.8}
                                >
                                    <View style={[styles.optionIconWrapper, { backgroundColor: '#dcfce7' }]}>
                                        <Feather name="file-text" size={24} color="#10b981" />
                                    </View>
                                    <View style={styles.optionTextContainer}>
                                        <Text style={[styles.optionTitle, { color: '#047857' }]}>Documento PDF</Text>
                                        <Text style={styles.optionDescription}>Selecione um ficheiro PDF do seu telemóvel.</Text>
                                    </View>
                                    <Feather name="chevron-right" size={20} color="#10b981" />
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                </View>
            </Modal>
        </ScrollView>
    );
};

const getStatusColor = (status, light = false) => {
    switch (status) {
        case 'verified': return light ? '#d1fae5' : '#059669'; // Verde
        case 'rejected': return light ? '#fee2e2' : '#dc2626'; // Vermelho
        case 'uploaded': return light ? '#fef3c7' : '#d97706'; // Âmbar (Em Análise)
        default: return light ? '#f1f5f9' : '#94a3b8'; // Cinza/Slate (Pendente)
    }
};

const getStatusLabel = (status) => {
    switch (status) {
        case 'verified': return 'Aprovado';
        case 'rejected': return 'Rejeitado';
        case 'uploaded': return 'Em Análise';
        default: return 'Pendente';
    }
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc' },
    header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
    title: { fontSize: 26, fontWeight: '900', color: '#0f172a', marginBottom: 6 },
    subtitle: { fontSize: 14, color: '#64748b', lineHeight: 20 },

    progressContainer: { paddingHorizontal: 20, paddingTop: 16 },
    progressCard: {
        backgroundColor: '#ffffff',
        padding: 18,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
        elevation: 2
    },
    progressHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
    progressIconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#eff6ff', alignItems: 'center', justifyContent: 'center' },
    progressTitle: { fontSize: 15, fontWeight: '800', color: '#1e293b' },
    progressSubtitle: { fontSize: 13, color: '#64748b', marginTop: 2, lineHeight: 18 },
    progressBarWrapper: { marginTop: 4 },
    progressBarTrack: { height: 8, backgroundColor: '#e2e8f0', borderRadius: 4, overflow: 'hidden' },
    progressBarFill: { height: '100%', backgroundColor: '#2563eb', borderRadius: 4 },
    progressCounterText: { fontSize: 12, fontWeight: '700', color: '#2563eb', textAlign: 'right', marginTop: 6 },

    allSubmittedCard: {
        backgroundColor: '#ecfdf5',
        borderColor: '#a7f3d0',
        borderWidth: 1,
        borderRadius: 20,
        padding: 18,
        flexDirection: 'row',
        gap: 14,
        shadowColor: '#10b981',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 10,
        elevation: 2
    },
    allSubmittedIconBox: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#d1fae5', alignItems: 'center', justifyContent: 'center' },
    allSubmittedTitle: { fontSize: 16, fontWeight: '800', color: '#065f46' },
    allSubmittedSubtitle: { fontSize: 13, color: '#047857', marginTop: 4, lineHeight: 18 },
    goToSimBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: '#059669',
        paddingVertical: 10,
        paddingHorizontal: 16,
        borderRadius: 12,
        marginTop: 12,
        alignSelf: 'flex-start'
    },
    goToSimBtnText: { color: '#ffffff', fontWeight: '800', fontSize: 13 },

    docList: { padding: 20 },
    docCard: {
        backgroundColor: '#fff',
        padding: 20,
        borderRadius: 22,
        marginBottom: 18,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
        elevation: 2
    },
    rejectedCard: { borderColor: '#fee2e2', backgroundColor: '#fffafb' },
    docHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
    iconBox: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    docLabel: { fontSize: 16, fontWeight: '800', color: '#1e293b' },
    statusDot: { width: 8, height: 8, borderRadius: 4 },
    statusText: { fontSize: 13, fontWeight: '700' },
    
    rejectionBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#fff1f2',
        padding: 12,
        borderRadius: 14,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: '#fecdd3'
    },
    rejectionText: { color: '#be123c', fontSize: 13, fontWeight: '600', flex: 1 },

    actionArea: { marginTop: 2 },
    pickBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        padding: 16,
        borderRadius: 16,
        borderStyle: 'dashed',
        borderWidth: 1.5,
        borderColor: '#2563eb',
        backgroundColor: '#eff6ff'
    },
    pickText: { color: '#2563eb', fontWeight: '800', fontSize: 14 },

    previewBox: {
        backgroundColor: '#f8fafc',
        padding: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        gap: 12
    },
    previewInfoRow: {
        flexDirection: 'row',
        alignItems: 'center'
    },
    preview: { width: 56, height: 56, borderRadius: 12 },
    selectedFileText: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
    readyToSubmitHint: { fontSize: 12, color: '#64748b', marginTop: 2 },
    cancelFileBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
    submitBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: '#2563eb',
        paddingVertical: 13,
        borderRadius: 14,
        shadowColor: '#2563eb',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 3
    },
    btnText: { color: '#fff', fontWeight: '800', fontSize: 14 },

    /* Bloco Em Análise */
    inReviewContainer: {
        backgroundColor: '#fefce8',
        borderColor: '#fef08a',
        borderWidth: 1,
        borderRadius: 16,
        padding: 14,
    },
    inReviewRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between'
    },
    inReviewBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#fef3c7',
        borderColor: '#fde68a',
        borderWidth: 1,
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: 12,
    },
    inReviewBadgeText: {
        color: '#b45309',
        fontWeight: '800',
        fontSize: 14
    },
    replaceBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 10,
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0'
    },
    replaceBtnText: {
        color: '#2563eb',
        fontSize: 13,
        fontWeight: '700'
    },
    inReviewHintText: {
        fontSize: 12,
        color: '#854d0e',
        marginTop: 8,
        lineHeight: 16
    },

    /* Bloco Aprovado */
    verifiedContainer: {
        backgroundColor: '#f0fdf4',
        borderColor: '#bbf7d0',
        borderWidth: 1,
        borderRadius: 16,
        padding: 14,
    },
    verifiedBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#dcfce7',
        alignSelf: 'flex-start',
        paddingVertical: 6,
        paddingHorizontal: 14,
        borderRadius: 10,
    },
    verifiedBadgeText: {
        color: '#15803d',
        fontWeight: '800',
        fontSize: 13
    },
    verifiedHintText: {
        fontSize: 12,
        color: '#166534',
        marginTop: 6
    },

    rePickBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        padding: 15,
        borderRadius: 16,
        backgroundColor: '#dc2626',
        shadowColor: '#dc2626',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8
    },

    cameraOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'space-between', alignItems: 'center', padding: 40 },
    faceGuide: {
        width: 280,
        height: 380,
        borderWidth: 2,
        borderColor: '#fff',
        borderRadius: 140,
        borderStyle: 'dashed',
        marginTop: 40
    },
    cameraControls: { width: '100%', alignItems: 'center', marginBottom: 20 },
    captureBtn: {
        width: 84,
        height: 84,
        borderRadius: 42,
        backgroundColor: 'rgba(255,255,255,0.3)',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 4,
        borderColor: '#fff'
    },
    captureBtnInner: { width: 66, height: 66, borderRadius: 33, backgroundColor: '#fff' },
    closeCamera: { alignSelf: 'flex-end', marginTop: 10 },
    
    // Modal premium styles
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        justifyContent: 'flex-end',
    },
    premiumModalCard: {
        backgroundColor: '#ffffff',
        borderTopLeftRadius: 32,
        borderTopRightRadius: 32,
        padding: 28,
        paddingBottom: Platform.OS === 'ios' ? 40 : 28,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -10 },
        shadowOpacity: 0.1,
        shadowRadius: 20,
        elevation: 10,
    },
    modalHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    modalTitle: {
        fontSize: 24,
        fontWeight: '900',
        color: '#1e293b',
        letterSpacing: -0.5,
    },
    modalCloseBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#f1f5f9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalSubtitle: {
        fontSize: 15,
        color: '#64748b',
        marginBottom: 24,
        lineHeight: 22,
    },
    modalOptionsContainer: {
        width: '100%',
    },
    premiumOptionCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 20,
        borderRadius: 20,
        borderWidth: 2,
    },
    optionIconWrapper: {
        width: 52,
        height: 52,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 16,
    },
    optionTextContainer: {
        flex: 1,
    },
    optionTitle: {
        fontSize: 17,
        fontWeight: '800',
        marginBottom: 4,
    },
    optionDescription: {
        fontSize: 13,
        color: '#64748b',
    },
    ocrPreviewStrip: {
        marginTop: 10,
        marginBottom: 4,
        padding: 10,
        borderRadius: 10,
        backgroundColor: '#eff6ff',
        borderWidth: 1,
        borderColor: '#bfdbfe',
    },
    ocrPreviewTitle: {
        fontSize: 11,
        fontWeight: '700',
        color: '#1e3a8a',
        marginBottom: 2,
    },
    ocrPreviewText: {
        fontSize: 11.5,
        color: '#1e293b',
    },
    identityPairCard: {
        marginHorizontal: 20,
        marginBottom: 16,
        padding: 16,
        borderRadius: 18,
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#dbeafe',
        shadowColor: '#1d4ed8',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.06,
        shadowRadius: 14,
        elevation: 3,
    },
    identityPairHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 4,
    },
    identityPairTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#0f172a',
        flex: 1,
    },
    identityPairSubtitle: {
        fontSize: 12,
        color: '#64748b',
        lineHeight: 17,
        marginBottom: 12,
    },
    identityPairRow: {
        flexDirection: 'row',
        gap: 12,
    },
    identitySlot: {
        flex: 1,
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: '#cbd5e1',
        overflow: 'hidden',
        backgroundColor: '#f8fafc',
    },
    identitySlotImg: {
        width: '100%',
        height: 116,
    },
    identitySlotEmpty: {
        height: 116,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 8,
    },
    identitySlotEmptyText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#1d4ed8',
        textAlign: 'center',
    },
    identitySlotFooter: {
        paddingVertical: 8,
        paddingHorizontal: 8,
        backgroundColor: '#ffffff',
        borderTopWidth: 1,
        borderTopColor: '#e2e8f0',
    },
    identitySlotLabel: {
        fontSize: 11.5,
        fontWeight: '800',
        color: '#0f172a',
    },
    identitySlotStatus: {
        fontSize: 10.5,
        fontWeight: '700',
        marginTop: 1,
    },
    selfieInstructionBox: {
        position: 'absolute',
        top: 90,
        left: 24,
        right: 24,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 12,
    },
    selfieInstructionText: {
        color: '#ffffff',
        fontSize: 13,
        fontWeight: '600',
        textAlign: 'center',
    },
});

export default DocumentCenter;