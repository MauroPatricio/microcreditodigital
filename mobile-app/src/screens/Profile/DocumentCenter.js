import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image, ActivityIndicator, Modal, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import api from '../../services/api';
import { useAlert } from '../../context/AlertContext';
import { useAuth } from '../../context/AuthContext';
import { appendFileToFormData, getMultipartRequestConfig } from '../../utils/webUpload';
import { ocrService } from '../../services';
import SecureDocumentImage from '../../components/SecureDocumentImage';

const REQUIRED_DOC_TYPES = [
    { type: 'identity_card', label: 'Bilhete de Identidade (Frente)', icon: 'file-text' },
    { type: 'identity_back', label: 'Bilhete de Identidade (Verso)', icon: 'file-text' },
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
    const [cameraMode, setCameraMode] = useState('selfie'); // 'selfie' | 'document'
    const [cameraTargetIndex, setCameraTargetIndex] = useState(null);
    const [isCapturing, setIsCapturing] = useState(false);
    const [cameraReady, setCameraReady] = useState(false);
    const [docFrameAligned, setDocFrameAligned] = useState(false);
    const [captureReview, setCaptureReview] = useState(null);
    const [permission, requestPermission] = useCameraPermissions();
    const cameraRef = useRef(null);

    useEffect(() => {
        if (!cameraVisible || !cameraReady) {
            setDocFrameAligned(false);
            return;
        }
        setDocFrameAligned(false);
        const delayMs = cameraMode === 'selfie' ? 1400 : 1800;
        const timer = setTimeout(() => {
            setDocFrameAligned(true);
        }, delayMs);
        return () => clearTimeout(timer);
    }, [cameraVisible, cameraReady, cameraMode]);

    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const updateDocumentAt = (index, patch) => {
        setDocuments((prev) =>
            prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
        );
    };

    // Modal de seleção de tipo de arquivo
    const [pickerModalVisible, setPickerModalVisible] = useState(false);
    const [activeDocIndex, setActiveDocIndex] = useState(null);
    const [isAccountVerified, setIsAccountVerified] = useState(false);
    const [identityVerification, setIdentityVerification] = useState(null);
    const [clientProfile, setClientProfile] = useState({ name: '', identityDocument: '', dateOfBirth: '' });
    const [ocrPreviews, setOcrPreviews] = useState({});
    const { showAlert } = useAlert();
    const { updateUser } = useAuth();

    const normalizeCmp = (val) =>
        String(val || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9]/g, '')
            .toUpperCase();

    const getDocOcrEligibility = (docType) => {
        if (!['identity_card', 'identity_back'].includes(docType)) {
            return { checked: false, eligible: true, reasons: [] };
        }
        const state = ocrPreviews[docType];
        if (!state) return { checked: false, eligible: true, reasons: [] };
        if (state.loading) return { checked: false, eligible: false, loading: true, reasons: ['A validar documento...'] };
        const res = state.result;
        if (!res) return { checked: false, eligible: true, reasons: [] };

        const reasons = [];
        const f = res.fields || {};
        const minConfidence = docType === 'identity_back' ? 35 : 45;

        if (res.qualityPassed === false) {
            reasons.push(
                res.warnings?.[0] ||
                'A qualidade da fotografia não é suficiente. Aproxime o BI da câmara com boa luz e sem reflexos.'
            );
        } else if (!res.success || res.lowConfidence || (res.confidence > 0 && res.confidence < minConfidence)) {
            reasons.push(
                res.warnings?.[0] ||
                'Não foi possível identificar correctamente os dados. Por favor, volte a fotografar o documento, aproximando-o da câmara.'
            );
        }
        if (f.isExpired) {
            reasons.push(`O documento já não é válido ou está caducado/expirado (validade: ${f.expiryDate?.display || 'expirada'}).`);
        }
        if (f.isInvalidIssueDate) {
            reasons.push(`Data de emissão inválida (${f.issueDate?.display || ''}): deve ser igual ou inferior ao ano corrente.`);
        }
        if (docType === 'identity_card' && res.success && !f.documentNumber && !f.fullName) {
            reasons.push('Não foi possível identificar correctamente os dados. Por favor, volte a fotografar o documento, aproximando-o da câmara.');
        }
        if (docType === 'identity_back' && res.success && (!res.rawText || res.rawText.trim().length < 10)) {
            reasons.push('Não foi possível identificar correctamente os dados. Por favor, volte a fotografar o documento, aproximando-o da câmara.');
        }
        // No verso do BI, o MRZ pode trazer o número de série do cartão (ex: AA85148992110) em vez do Nº do BI (12 dígitos + letra).
        const isFullBiFormat = f.documentNumber && /^\d{12}[A-Z]$/i.test(normalizeCmp(f.documentNumber));
        const shouldCompareDocNum = docType === 'identity_card' || isFullBiFormat;
        if (shouldCompareDocNum && f.documentNumber && clientProfile.identityDocument) {
            if (normalizeCmp(f.documentNumber) !== normalizeCmp(clientProfile.identityDocument)) {
                reasons.push(`Nº do BI (${f.documentNumber}) não confere com o seu perfil (${clientProfile.identityDocument}).`);
            }
        }
        const otherType = docType === 'identity_card' ? 'identity_back' : 'identity_card';
        const otherDocNum = ocrPreviews[otherType]?.result?.fields?.documentNumber;
        const otherIsFullBi = otherDocNum && /^\d{12}[A-Z]$/i.test(normalizeCmp(otherDocNum));
        if (isFullBiFormat && otherIsFullBi && normalizeCmp(f.documentNumber) !== normalizeCmp(otherDocNum)) {
            reasons.push('O número do BI na frente e no verso não coincidem.');
        }

        if (docType === 'identity_card' && f.birthDate?.iso && clientProfile.dateOfBirth) {
            const profDate = new Date(clientProfile.dateOfBirth);
            if (!isNaN(profDate.getTime())) {
                const localYmd = `${profDate.getFullYear()}-${String(profDate.getMonth() + 1).padStart(2, '0')}-${String(profDate.getDate()).padStart(2, '0')}`;
                const utcYmd = profDate.toISOString().slice(0, 10);
                if (f.birthDate.iso !== localYmd && f.birthDate.iso !== utcYmd) {
                    const profDisplay = profDate.toLocaleDateString('pt-PT');
                    reasons.push(`Data de nascimento (${f.birthDate.display}) não confere com a definida no seu perfil (${profDisplay}).`);
                }
            }
        }

        return {
            checked: true,
            eligible: reasons.length === 0,
            loading: false,
            reasons,
        };
    };

    const triggerDocOcrPreview = async (docType, asset) => {
        if (!['identity_card', 'identity_back', 'nuit'].includes(docType) || !asset?.uri) return;
        setOcrPreviews((prev) => ({ ...prev, [docType]: { loading: true, result: null } }));
        try {
            const targetType = docType === 'nuit' ? 'nuit' : docType === 'identity_back' ? 'identity_back' : 'identity';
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
            setClientProfile({
                name: user.name || '',
                identityDocument: user.identityDocument || '',
                dateOfBirth: user.dateOfBirth || '',
            });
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
                    const selfieIndex = documents.findIndex(d => d.type === 'selfie');
                    if (selfieIndex !== -1) {
                        updateDocumentAt(selfieIndex, {
                            file: picked.uri,
                            rawFile: picked.rawFile,
                            fileName: picked.fileName || 'selfie.jpg',
                            mimeType: picked.mimeType || 'image/jpeg',
                            status: 'pending',
                        });
                    }
                }
            } catch (e) {
                console.error('Erro ao selecionar selfie na Web:', e);
                showAlert('Erro', 'Não foi possível capturar a foto do cliente.');
            }
            return;
        }

        try {
            if (!permission?.granted) {
                const result = await requestPermission();
                if (!result.granted) return showAlert('Permissão', 'Acesso à câmara é necessário para tirar a selfie de validação.');
            }
            const selfieIndex = documents.findIndex(d => d.type === 'selfie');
            setCameraMode('selfie');
            setCameraTargetIndex(selfieIndex !== -1 ? selfieIndex : null);
            setCameraReady(false);
            setCameraVisible(true);
        } catch (err) {
            console.error('Erro ao abrir câmara de selfie:', err);
            showAlert('Erro', 'Não foi possível abrir a câmara.');
        }
    };

    const captureInAppPhoto = async () => {
        if (isCapturing || !cameraRef.current) return;
        setIsCapturing(true);
        try {
            const photo = await cameraRef.current.takePictureAsync({
                quality: 0.85,
                skipProcessing: false,
            });
            if (!photo?.uri) {
                showAlert('Erro', 'Não foi possível guardar a fotografia. Tente novamente.');
                return;
            }
            const isSelfieMode = cameraMode === 'selfie';
            let finalUri = photo.uri;

            // Recortar o centro quadrado da foto do documento para aproximar o BI e remover o fundo,
            // ou redimensionar/comprimir a Selfie para evitar erro de rede no upload
            if (isSelfieMode) {
                try {
                    const resized = await ImageManipulator.manipulateAsync(
                        photo.uri,
                        [{ resize: { width: 900 } }],
                        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
                    );
                    if (resized?.uri) {
                        finalUri = resized.uri;
                    }
                } catch (resizeErr) {
                    console.warn('Falha ao redimensionar selfie:', resizeErr?.message || resizeErr);
                }
            } else if (photo.width && photo.height) {
                try {
                    const cropSize = Math.round(Math.min(photo.width, photo.height) * 0.78);
                    const originX = Math.max(0, Math.round((photo.width - cropSize) / 2));
                    const originY = Math.max(0, Math.round((photo.height - cropSize) / 2));
                    const cropped = await ImageManipulator.manipulateAsync(
                        photo.uri,
                        [{ crop: { originX, originY, width: cropSize, height: cropSize } }],
                        { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG }
                    );
                    if (cropped?.uri) {
                        finalUri = cropped.uri;
                    }
                } catch (cropErr) {
                    console.warn('Falha ao recortar enquadramento do documento:', cropErr?.message || cropErr);
                }
            }

            const targetIdx = isSelfieMode
                ? documents.findIndex(d => d.type === 'selfie')
                : cameraTargetIndex;

            if (targetIdx !== null && targetIdx !== -1 && documents[targetIdx]) {
                const targetType = documents[targetIdx].type;
                const fileName = isSelfieMode ? 'selfie.jpg' : `doc_${targetType}_${Date.now()}.jpg`;
                setCameraVisible(false);
                setCameraReady(false);
                setDocFrameAligned(false);

                if (!isSelfieMode && ['identity_card', 'identity_back'].includes(targetType)) {
                    // Abrir ecrã de revisão para o utilizador confirmar ou repetir a captura
                    setCaptureReview({
                        index: targetIdx,
                        docType: targetType,
                        uri: finalUri,
                        fileName,
                        mimeType: 'image/jpeg',
                    });
                } else {
                    updateDocumentAt(targetIdx, {
                        file: finalUri,
                        rawFile: null,
                        fileName,
                        mimeType: 'image/jpeg',
                        status: 'pending',
                    });
                    if (!isSelfieMode) {
                        setTimeout(() => {
                            triggerDocOcrPreview(targetType, {
                                uri: finalUri,
                                file: null,
                                fileName,
                                mimeType: 'image/jpeg',
                            });
                        }, 300);
                    }
                }
            } else {
                setCameraVisible(false);
            }
        } catch (err) {
            console.error('Erro ao capturar foto na câmara integrada:', err);
            showAlert('Erro', 'Falha ao capturar a fotografia. Tente novamente com boa iluminação.');
        } finally {
            setIsCapturing(false);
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
            if (Platform.OS === 'web') {
                const picked = await pickWebCameraFile('environment');
                if (picked) {
                    const targetType = documents[index].type;
                    updateDocumentAt(index, {
                        file: picked.uri,
                        rawFile: picked.rawFile || null,
                        fileName: picked.fileName || `doc_${targetType}.jpg`,
                        mimeType: picked.mimeType || 'image/jpeg',
                        status: 'pending',
                    });
                    triggerDocOcrPreview(targetType, {
                        uri: picked.uri,
                        file: picked.rawFile,
                        fileName: picked.fileName,
                        mimeType: picked.mimeType,
                    });
                }
                return;
            }

            // Aguardar o fecho completo do Modal antes de pedir permissão / abrir câmara nativa
            await delay(350);

            if (!permission?.granted) {
                const result = await requestPermission();
                if (!result.granted) {
                    return showAlert('Permissão', 'Autorize o acesso à câmara para fotografar o documento.');
                }
            }

            // Usar câmara integrada (<CameraView>) em vez de Intent externa para evitar
            // crashes de cropper (allowsEditing) e fecho da app por falta de memória no Android
            setCameraMode('document');
            setCameraTargetIndex(index);
            setCameraReady(false);
            setCameraVisible(true);
        } catch (err) {
            console.error('Erro ao abrir câmara do documento:', err);
            showAlert('Erro', 'Não foi possível abrir a câmara para fotografar o documento.');
        }
    };

    const openImagePicker = async (index) => {
        setPickerModalVisible(false);
        if (index === null || index === undefined || !documents[index]) return;
        try {
            if (Platform.OS !== 'web') {
                await delay(350);
            }
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                // Evitar cropper nativo no Android (causa crashes em vários fabricantes)
                allowsEditing: Platform.OS === 'ios',
                quality: 0.7,
            });

            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                const targetType = documents[index].type;
                updateDocumentAt(index, {
                    file: asset.uri,
                    rawFile: asset.file || null,
                    fileName: asset.fileName || `doc_${targetType}.jpg`,
                    mimeType: asset.mimeType || asset.file?.type || 'image/jpeg',
                    status: 'pending',
                });
                triggerDocOcrPreview(targetType, asset);
            }
        } catch (err) {
            console.error('Erro ao escolher imagem da galeria:', err);
            showAlert('Erro', 'Não foi possível seleccionar a imagem da galeria.');
        }
    };

    const openDocumentPicker = async (index) => {
        setPickerModalVisible(false);
        if (index === null || index === undefined || !documents[index]) return;
        try {
            if (Platform.OS !== 'web') {
                await delay(350);
            }
            const result = await DocumentPicker.getDocumentAsync({
                type: 'application/pdf',
                copyToCacheDirectory: true
            });

            if (!result.canceled && result.assets && result.assets.length > 0) {
                const asset = result.assets[0];
                const targetType = documents[index].type;
                updateDocumentAt(index, {
                    file: asset.uri,
                    rawFile: asset.file || null,
                    fileName: asset.name || `doc_${targetType}.pdf`,
                    mimeType: asset.mimeType || asset.file?.type || 'application/pdf',
                    status: 'pending',
                });
            }
        } catch (error) {
            console.error('Erro ao escolher PDF:', error);
            showAlert('Erro', 'Não foi possível seleccionar o ficheiro PDF.');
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

        // Pré-validação OCR obrigatória antes de submeter BI (Frente/Verso) ou Selfie
        if (['identity_card', 'identity_back'].includes(doc.type)) {
            const elig = getDocOcrEligibility(doc.type);
            if (elig.loading) {
                showAlert('Aguarde', 'A validação do documento ainda está em curso.');
                return;
            }
            if (elig.checked && !elig.eligible) {
                showAlert(
                    'Não Elegível para Submissão',
                    elig.reasons.join('\n') || 'Corrija a fotografia do BI antes de submeter.'
                );
                return;
            }
        }

        if (doc.type === 'selfie') {
            const frontElig = getDocOcrEligibility('identity_card');
            const backElig = getDocOcrEligibility('identity_back');
            const frontReady = (frontElig.checked && frontElig.eligible) || ['uploaded', 'verified'].includes(identityDocItem?.status);
            const backReady = (backElig.checked && backElig.eligible) || ['uploaded', 'verified'].includes(identityBackItem?.status);
            if ((frontElig.checked && !frontElig.eligible) || (backElig.checked && !backElig.eligible)) {
                showAlert(
                    'BI Não Elegível',
                    'Corrija primeiro o BI (Frente/Verso) que falhou na validação antes de submeter a Selfie.'
                );
                return;
            }
            if (!frontReady || !backReady) {
                showAlert(
                    'Valide o BI Primeiro',
                    'Antes de submeter a Selfie, carregue e valide a Frente e o Verso do BI.'
                );
                return;
            }
        }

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

            const uploadConfig = {
                ...getMultipartRequestConfig(),
                timeout: 90000,
            };
            const uploadRes = await api.post('/clients/documents/me', formData, uploadConfig);
            const faceMatch = uploadRes.data?.data?.faceMatch;

            // Atualiza status localmente para 'uploaded' e limpa file local
            const newDocs = [...documents];
            newDocs[index].status = 'uploaded';
            newDocs[index].file = null;
            newDocs[index].rawFile = null;
            setDocuments(newDocs);

            if (faceMatch && ['mismatch', 'no_face_id', 'no_face_selfie'].includes(faceMatch.status)) {
                showAlert('Atenção — Comparação Facial', faceMatch.message || 'As fotografias do BI e da Selfie parecem divergentes.');
            } else if (faceMatch && faceMatch.status === 'matched') {
                showAlert('Sucesso', `Documento submetido! Identidade facial confirmada (${faceMatch.score}% de semelhança).`);
            } else {
                showAlert('Sucesso', 'Documento submetido para análise!');
            }
            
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
    const identityBackIndex = documents.findIndex(d => d.type === 'identity_back');
    const selfieDocIndex = documents.findIndex(d => d.type === 'selfie');
    const identityDocItem = identityDocIndex !== -1 ? documents[identityDocIndex] : null;
    const identityBackItem = identityBackIndex !== -1 ? documents[identityBackIndex] : null;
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
                                    Submeta todos os {documents.length} documentos obrigatórios (BI frente e verso) para que a instituição de crédito possa validar a sua conta.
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

            {/* Cartão de Validação Visual: BI (Frente e Verso) ↔ Foto do Cliente (Selfie) */}
            {identityDocItem && identityBackItem && selfieDocItem && (
                <View style={styles.identityPairCard}>
                    <View style={styles.identityPairHeader}>
                        <Feather name="shield" size={18} color="#1d4ed8" />
                        <Text style={styles.identityPairTitle}>Validação Facial: BI (Frente/Verso) ↔ sua foto</Text>
                    </View>
                    <Text style={styles.identityPairSubtitle}>
                        Envie a frente e o verso do seu Bilhete de Identidade e tire uma selfie nítida. O sistema valida automaticamente a elegibilidade antes de submeter.
                    </Text>
                    {(() => {
                        const frontElig = getDocOcrEligibility('identity_card');
                        const backElig = getDocOcrEligibility('identity_back');
                        const allReasons = [...frontElig.reasons, ...backElig.reasons];
                        const hasFront = Boolean(identityDocItem.file || ['uploaded', 'verified'].includes(identityDocItem.status));
                        const hasBack = Boolean(identityBackItem.file || ['uploaded', 'verified'].includes(identityBackItem.status));
                        const hasSelfie = Boolean(selfieDocItem.file || ['uploaded', 'verified'].includes(selfieDocItem.status));
                        if (!frontElig.checked && !backElig.checked && !hasSelfie) return null;

                        const isNotEligible = allReasons.length > 0;
                        const isFullyEligible = !isNotEligible && hasFront && hasBack && hasSelfie &&
                            (!identityDocItem.file || frontElig.eligible) &&
                            (!identityBackItem.file || backElig.eligible);

                        return (
                            <View style={{
                                marginBottom: 12,
                                padding: 10,
                                borderRadius: 10,
                                backgroundColor: isNotEligible ? '#fef2f2' : isFullyEligible ? '#ecfdf5' : '#fffbeb',
                                borderWidth: 1,
                                borderColor: isNotEligible ? '#ef4444' : isFullyEligible ? '#10b981' : '#f59e0b',
                            }}>
                                <Text style={{
                                    fontSize: 12,
                                    fontWeight: '800',
                                    color: isNotEligible ? '#991b1b' : isFullyEligible ? '#065f46' : '#92400e',
                                }}>
                                    {isNotEligible
                                        ? 'Não Elegível — Corrija antes de submeter'
                                        : isFullyEligible
                                        ? 'Elegível para Submissão (BI Frente/Verso + Selfie validados)'
                                        : 'Pré-validação em curso — complete as 3 fotografias'}
                                </Text>
                                {allReasons.map((r, ri) => (
                                    <Text key={ri} style={{ fontSize: 11.5, color: '#7f1d1d', marginTop: 2 }}>• {r}</Text>
                                ))}
                            </View>
                        );
                    })()}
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
                                {identityVerification.mismatchReason || 'As fotos do BI (frente/verso) e a sua selfie não coincidem. Tire novas fotos válidas e reenvie.'}
                            </Text>
                        </View>
                    )}
                    <View style={styles.identityPairRow}>
                        {/* Slot BI Frente */}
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
                                            <Text style={styles.identitySlotEmptyText}>BI (Frente) enviado</Text>
                                        </View>
                                    }
                                />
                            ) : (
                                <View style={styles.identitySlotEmpty}>
                                    <Feather name="credit-card" size={26} color="#2563eb" />
                                    <Text style={styles.identitySlotEmptyText}>Fotografar Frente</Text>
                                </View>
                            )}
                            <View style={styles.identitySlotFooter}>
                                <Text style={styles.identitySlotLabel}>1. BI (Frente)</Text>
                                <Text style={[styles.identitySlotStatus, { color: getStatusColor(identityDocItem.status) }]}>
                                    {getStatusLabel(identityDocItem.status)}
                                </Text>
                            </View>
                        </TouchableOpacity>

                        {/* Slot BI Verso */}
                        <TouchableOpacity
                            style={[
                                styles.identitySlot,
                                identityBackItem.status === 'verified' && { borderColor: '#10b981' },
                                identityBackItem.status === 'rejected' && { borderColor: '#ef4444' }
                            ]}
                            onPress={() => pickImage(identityBackIndex)}
                            activeOpacity={0.85}
                        >
                            {identityBackItem.file ? (
                                <Image source={{ uri: identityBackItem.file }} style={styles.identitySlotImg} />
                            ) : identityBackItem.id ? (
                                <SecureDocumentImage
                                    documentId={identityBackItem.id}
                                    style={styles.identitySlotImg}
                                    showLoader
                                    fallback={
                                        <View style={styles.identitySlotEmpty}>
                                            <Feather name="credit-card" size={26} color="#2563eb" />
                                            <Text style={styles.identitySlotEmptyText}>BI (Verso) enviado</Text>
                                        </View>
                                    }
                                />
                            ) : (
                                <View style={styles.identitySlotEmpty}>
                                    <Feather name="credit-card" size={26} color="#2563eb" />
                                    <Text style={styles.identitySlotEmptyText}>Fotografar Verso</Text>
                                </View>
                            )}
                            <View style={styles.identitySlotFooter}>
                                <Text style={styles.identitySlotLabel}>2. BI (Verso)</Text>
                                <Text style={[styles.identitySlotStatus, { color: getStatusColor(identityBackItem.status) }]}>
                                    {getStatusLabel(identityBackItem.status)}
                                </Text>
                            </View>
                        </TouchableOpacity>
                    </View>

                    <View style={[styles.identityPairRow, { marginTop: 10 }]}>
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
                                <Text style={styles.identitySlotLabel}>3. Foto do Cliente (Selfie)</Text>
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

                                        {ocrPreviews[doc.type] && (() => {
                                            const ocrItem = ocrPreviews[doc.type];
                                            const ocrRes = ocrItem.result;
                                            const docElig = getDocOcrEligibility(doc.type);
                                            const hasOcrError = Boolean(
                                                (docElig.checked && !docElig.eligible) ||
                                                (ocrRes && (
                                                    !ocrRes.success ||
                                                    ocrRes.fields?.isExpired ||
                                                    (Array.isArray(ocrRes.warnings) && ocrRes.warnings.length > 0)
                                                ))
                                            );
                                            return (
                                                <View style={[
                                                    styles.ocrPreviewStrip,
                                                    hasOcrError && { backgroundColor: '#fef2f2', borderColor: '#fecaca' }
                                                ]}>
                                                    {ocrItem.loading ? (
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                            <ActivityIndicator size="small" color="#2563eb" />
                                                            <Text style={styles.ocrPreviewText}>A validar documento...</Text>
                                                        </View>
                                                    ) : ocrRes ? (
                                                        <View>
                                                            <Text style={[
                                                                styles.ocrPreviewTitle,
                                                                hasOcrError && { color: '#b91c1c' }
                                                            ]}>
                                                                {hasOcrError
                                                                    ? 'Erro na validação do documento (Não Elegível)'
                                                                    : `Elegível • ${ocrRes.engineLabel}`}
                                                            </Text>
                                                            {ocrRes.fields?.documentNumber ? (
                                                                <Text style={styles.ocrPreviewText}>
                                                                    BI detectado: {ocrRes.fields.documentNumber}
                                                                    {ocrRes.fields?.expiryDate?.display ? ` • Val: ${ocrRes.fields.expiryDate.display}` : ''}
                                                                </Text>
                                                            ) : null}
                                                            {ocrRes.fields?.nuit ? (
                                                                <Text style={styles.ocrPreviewText}>
                                                                    NUIT detectado: {ocrRes.fields.nuit}
                                                                </Text>
                                                            ) : null}
                                                            {docElig.reasons.map((r, ri) => (
                                                                <Text key={`er-${ri}`} style={[styles.ocrPreviewText, { color: '#b91c1c', marginTop: 2, fontWeight: '600' }]}>
                                                                    • {r}
                                                                </Text>
                                                            ))}
                                                            {docElig.reasons.length === 0 && ocrRes.warnings?.map((w, wi) => (
                                                                <Text key={wi} style={[styles.ocrPreviewText, { color: '#b91c1c', marginTop: 2 }]}>
                                                                    • {w}
                                                                </Text>
                                                            ))}
                                                        </View>
                                                    ) : null}
                                                </View>
                                            );
                                        })()}

                                        {(() => {
                                            const ocrRes = ocrPreviews[doc.type]?.result;
                                            const ocrLoading = Boolean(ocrPreviews[doc.type]?.loading);
                                            const docElig = getDocOcrEligibility(doc.type);
                                            const hasOcrError = Boolean(
                                                (docElig.checked && !docElig.eligible) ||
                                                (ocrRes && (
                                                    !ocrRes.success ||
                                                    ocrRes.fields?.isExpired ||
                                                    (Array.isArray(ocrRes.warnings) && ocrRes.warnings.length > 0)
                                                ))
                                            );
                                            if (ocrLoading) {
                                                return (
                                                    <TouchableOpacity
                                                        disabled
                                                        style={[styles.submitBtn, { opacity: 0.7 }]}
                                                    >
                                                        <ActivityIndicator color="#fff" size="small" />
                                                        <Text style={styles.btnText}>A validar elegibilidade...</Text>
                                                    </TouchableOpacity>
                                                );
                                            }
                                            if (hasOcrError) {
                                                const allowBypass = !['identity_card', 'identity_back'].includes(doc.type) || (docElig.eligible && !ocrRes?.fields?.isExpired);
                                                return (
                                                    <View style={{ gap: 8 }}>
                                                        <TouchableOpacity
                                                            onPress={() => pickImage(index)}
                                                            disabled={isUploading}
                                                            style={[styles.submitBtn, { backgroundColor: '#dc2626' }]}
                                                            activeOpacity={0.8}
                                                        >
                                                            <Feather name="refresh-cw" size={16} color="#fff" />
                                                            <Text style={styles.btnText}>Carregar novamente</Text>
                                                        </TouchableOpacity>
                                                        {allowBypass && (
                                                            <TouchableOpacity
                                                                onPress={() => uploadDoc(doc, index)}
                                                                disabled={isUploading}
                                                                style={{ alignItems: 'center', paddingVertical: 4 }}
                                                            >
                                                                <Text style={{ fontSize: 12, color: '#64748b', fontWeight: '600', textDecorationLine: 'underline' }}>
                                                                    {isUploading ? 'A enviar...' : 'Submeter mesmo assim'}
                                                                </Text>
                                                            </TouchableOpacity>
                                                        )}
                                                    </View>
                                                );
                                            }
                                            return (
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
                                            );
                                        })()}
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

            {/* In-App Camera Modal (Selfie & BI Frente/Verso / Documentos) */}
            <Modal
                visible={cameraVisible}
                animationType="slide"
                onRequestClose={() => setCameraVisible(false)}
            >
                <View style={{ flex: 1, backgroundColor: '#000' }}>
                    {cameraVisible && (
                        <CameraView
                            style={StyleSheet.absoluteFill}
                            facing={cameraMode === 'selfie' ? 'front' : 'back'}
                            zoom={cameraMode === 'document' ? 0.14 : 0}
                            autofocus="on"
                            ref={cameraRef}
                            onCameraReady={() => setCameraReady(true)}
                            onMountError={(e) => {
                                console.error('Erro ao iniciar CameraView:', e);
                                setCameraVisible(false);
                                showAlert('Câmara Indisponível', 'Não foi possível iniciar a câmara. Pode escolher a foto pela Galeria.');
                            }}
                        />
                    )}
                    <View style={[StyleSheet.absoluteFill, styles.cameraOverlay]} pointerEvents="box-none">
                        <TouchableOpacity
                            onPress={() => {
                                setCameraVisible(false);
                                setCameraReady(false);
                                setDocFrameAligned(false);
                            }}
                            style={styles.closeCamera}
                        >
                            <Feather name="x" size={28} color="#fff" />
                        </TouchableOpacity>

                        <View style={styles.selfieInstructionBox}>
                            <Text style={styles.selfieInstructionText}>
                                {cameraMode === 'selfie'
                                    ? 'Coloque o seu rosto dentro do círculo para comparação com a foto do BI'
                                    : cameraTargetIndex !== null && documents[cameraTargetIndex]?.type === 'identity_card'
                                        ? 'Por favor, aproxime o Bilhete de Identidade da câmara, garantindo que todos os dados estejam visíveis e legíveis. Evite fotografar o documento à distância. Mantenha o BI dentro da área de captura, com boa iluminação e sem reflexos.'
                                        : cameraTargetIndex !== null && documents[cameraTargetIndex]?.type === 'identity_back'
                                            ? 'Agora, aproxime o verso do Bilhete de Identidade da câmara. Certifique-se de que todos os caracteres, incluindo os números e a zona de leitura automática (MRZ), estejam nítidos e completamente visíveis.'
                                            : 'Aproxime o documento dentro do quadrado com boa luz'}
                            </Text>
                        </View>

                        {cameraMode === 'selfie' ? (
                            <TouchableOpacity
                                activeOpacity={0.95}
                                onPress={() => setDocFrameAligned(true)}
                                style={[
                                    styles.faceGuide,
                                    {
                                        borderColor: docFrameAligned ? '#10b981' : '#ef4444',
                                        backgroundColor: docFrameAligned ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                                    },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.docGuideBadge,
                                        { backgroundColor: docFrameAligned ? '#10b981' : '#ef4444' },
                                    ]}
                                >
                                    <Feather
                                        name={docFrameAligned ? 'check-circle' : 'alert-circle'}
                                        size={14}
                                        color="#fff"
                                    />
                                    <Text style={styles.docGuideBadgeText}>
                                        {docFrameAligned
                                            ? 'Rosto dentro do círculo! Tire a foto'
                                            : 'Posicione o rosto dentro do círculo'}
                                    </Text>
                                </View>
                            </TouchableOpacity>
                        ) : (
                            <TouchableOpacity
                                activeOpacity={0.95}
                                onPress={() => setDocFrameAligned(true)}
                                style={[
                                    styles.documentGuide,
                                    {
                                        borderColor: docFrameAligned ? '#10b981' : '#ef4444',
                                        backgroundColor: docFrameAligned ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                                    },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.docGuideBadge,
                                        { backgroundColor: docFrameAligned ? '#10b981' : '#ef4444' },
                                    ]}
                                >
                                    <Feather
                                        name={docFrameAligned ? 'check-circle' : 'alert-circle'}
                                        size={14}
                                        color="#fff"
                                    />
                                    <Text style={styles.docGuideBadgeText}>
                                        {docFrameAligned
                                            ? 'Tudo bem! Tire a foto agora'
                                            : 'Não enquadrado • Aproxime o BI no quadrado'}
                                    </Text>
                                </View>
                            </TouchableOpacity>
                        )}

                        <View style={styles.cameraControls}>
                            <TouchableOpacity
                                onPress={captureInAppPhoto}
                                style={[
                                    styles.captureBtn,
                                    {
                                        borderColor: docFrameAligned ? '#10b981' : '#ef4444',
                                    },
                                    (isCapturing || !cameraReady) && { opacity: 0.5 },
                                ]}
                                disabled={isCapturing || !cameraReady}
                            >
                                {isCapturing ? (
                                    <ActivityIndicator color="#fff" />
                                ) : (
                                    <View
                                        style={[
                                            styles.captureBtnInner,
                                            {
                                                backgroundColor: docFrameAligned ? '#10b981' : '#ef4444',
                                            },
                                        ]}
                                    />
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Modal de Confirmação / Repetição da Captura do BI */}
            <Modal visible={Boolean(captureReview)} animationType="fade" transparent={true}>
                <View style={styles.modalOverlay}>
                    <View style={styles.premiumModalCard}>
                        <View style={styles.modalHeaderRow}>
                            <Text style={styles.modalTitle}>Confirmar Fotografia</Text>
                            <TouchableOpacity onPress={() => setCaptureReview(null)} style={styles.modalCloseBtn}>
                                <Feather name="x" size={22} color="#94a3b8" />
                            </TouchableOpacity>
                        </View>
                        <Text style={styles.modalSubtitle}>
                            {captureReview?.docType === 'identity_card'
                                ? 'Verifique se os dados da frente do BI estão próximos, nítidos e sem reflexos antes de validar.'
                                : 'Verifique se os números e a zona MRZ no verso do BI estão nítidos e visíveis antes de validar.'}
                        </Text>

                        {captureReview?.uri && (
                            <Image
                                source={{ uri: captureReview.uri }}
                                style={{ width: '100%', height: 220, borderRadius: 14, backgroundColor: '#0f172a', marginBottom: 16 }}
                                resizeMode="contain"
                            />
                        )}

                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <TouchableOpacity
                                style={[styles.submitBtn, { flex: 1, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#cbd5e1' }]}
                                onPress={() => {
                                    const idx = captureReview?.index;
                                    setCaptureReview(null);
                                    if (idx !== undefined && idx !== null) {
                                        openCameraForDocument(idx);
                                    }
                                }}
                                activeOpacity={0.8}
                            >
                                <Feather name="refresh-cw" size={16} color="#334155" />
                                <Text style={[styles.submitText, { color: '#334155' }]}>Repetir Captura</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[styles.submitBtn, { flex: 1, backgroundColor: '#2563eb' }]}
                                onPress={() => {
                                    const rev = captureReview;
                                    setCaptureReview(null);
                                    if (!rev) return;
                                    updateDocumentAt(rev.index, {
                                        file: rev.uri,
                                        rawFile: null,
                                        fileName: rev.fileName,
                                        mimeType: rev.mimeType,
                                        status: 'pending',
                                    });
                                    setTimeout(() => {
                                        triggerDocOcrPreview(rev.docType, {
                                            uri: rev.uri,
                                            file: null,
                                            fileName: rev.fileName,
                                            mimeType: rev.mimeType,
                                        });
                                    }, 150);
                                }}
                                activeOpacity={0.8}
                            >
                                <Feather name="check" size={16} color="#ffffff" />
                                <Text style={styles.submitText}>Confirmar Foto</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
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
                        <Text style={styles.modalSubtitle}>
                            {activeDocIndex !== null && documents[activeDocIndex]?.type === 'identity_card'
                                ? 'Por favor, aproxime o Bilhete de Identidade da câmara, garantindo que todos os dados estejam visíveis e legíveis. Evite fotografar o documento à distância. Mantenha o BI dentro da área de captura, com boa iluminação e sem reflexos.'
                                : activeDocIndex !== null && documents[activeDocIndex]?.type === 'identity_back'
                                    ? 'Agora, aproxime o verso do Bilhete de Identidade da câmara. Certifique-se de que todos os caracteres, incluindo os números e a zona de leitura automática (MRZ), estejam nítidos e completamente visíveis.'
                                    : 'Como pretende carregar este documento?'}
                        </Text>
                        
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
        width: 268,
        height: 268,
        borderWidth: 3.5,
        borderColor: '#ef4444',
        borderRadius: 134,
        marginTop: 40,
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 14,
    },
    documentGuide: {
        width: '86%',
        maxWidth: 340,
        aspectRatio: 1,
        borderWidth: 3.5,
        borderColor: '#ef4444',
        borderRadius: 18,
        marginTop: 40,
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 12,
    },
    docGuideBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
    },
    docGuideBadgeText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: '700',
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