import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    ActivityIndicator,
    Platform,
    Image,
    Linking,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import api, { API_URL } from '../../services/api';
import { useAlert } from '../../context/AlertContext';
import { appendFileToFormData, getMultipartRequestConfig } from '../../utils/webUpload';

const ContractSigner = ({ route, navigation }) => {
    const { creditId } = route.params || {};
    const { showAlert } = useAlert();

    const [loadingData, setLoadingData] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [credit, setCredit] = useState(null);
    const [contract, setContract] = useState(null);

    const [downloading, setDownloading] = useState(false);
    const [selectedFile, setSelectedFile] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [signingDigital, setSigningDigital] = useState(false);

    const fetchContractData = useCallback(async () => {
        if (!creditId) {
            setLoadingData(false);
            return;
        }
        setLoadingData(true);
        setLoadError('');
        try {
            const [creditRes, contractRes] = await Promise.all([
                api.get(`/credits/${creditId}`),
                api.get(`/contracts/credit/${creditId}`).catch((err) => {
                    if (err?.response?.status === 404) return { data: { data: { contract: null } } };
                    throw err;
                }),
            ]);

            const loadedCredit = creditRes.data?.data?.credit || creditRes.data?.data || null;
            const loadedContract = contractRes.data?.data?.contract || null;
            setCredit(loadedCredit);
            setContract(loadedContract);
        } catch (error) {
            console.error('Erro ao carregar dados do contrato:', error);
            setLoadError(error.response?.data?.message || 'Não foi possível carregar os dados do contrato.');
        } finally {
            setLoadingData(false);
        }
    }, [creditId]);

    useEffect(() => {
        fetchContractData();
    }, [fetchContractData]);

    const contractStatus = credit?.contractStatus || contract?.status || 'pending_signature';
    const rejectionReason =
        credit?.manualContractUpload?.rejectionReason ||
        contract?.rejectionReason ||
        '';
    const isSignedApproved = contractStatus === 'signed';
    const isPendingReview = contractStatus === 'pending_review';
    const isRejected = contractStatus === 'rejected';

    const handleDownloadContract = async () => {
        if (!contract?._id) {
            showAlert('Indisponível', 'O PDF do contrato ainda está a ser preparado. Tente atualizar em alguns segundos.');
            return;
        }

        setDownloading(true);
        try {
            if (Platform.OS === 'web') {
                const res = await api.get(`/contracts/${contract._id}/file?download=1`, {
                    responseType: 'blob',
                });
                const blob = new Blob([res.data], { type: 'application/pdf' });
                const url = window.URL.createObjectURL(blob);
                const filename = `${contract.contractNumber || 'contrato'}.pdf`;

                const link = document.createElement('a');
                link.href = url;
                link.setAttribute('download', filename);
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => window.URL.revokeObjectURL(url), 5000);
                return;
            }

            const tokenRes = await api.post(`/contracts/${contract._id}/download-token`, {
                kind: 'template',
            });
            const downloadPath = tokenRes.data?.data?.downloadPath;
            if (!downloadPath) {
                throw new Error('Link de download indisponível.');
            }
            const fullUrl = `${API_URL}${downloadPath}`;
            await Linking.openURL(fullUrl);
        } catch (error) {
            console.error('Erro ao descarregar contrato:', error);
            showAlert('Erro', error.response?.data?.message || error.message || 'Não foi possível baixar o contrato PDF.');
        } finally {
            setDownloading(false);
        }
    };

    const pickPdfOrDocument = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['application/pdf', 'image/*'],
                copyToCacheDirectory: true,
            });
            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                const mime = asset.mimeType || asset.file?.type || 'application/pdf';
                setSelectedFile({
                    uri: asset.uri,
                    rawFile: asset.file || null,
                    name: asset.name || `contrato_assinado_${Date.now()}.${mime.includes('pdf') ? 'pdf' : 'jpg'}`,
                    type: mime,
                    isImage: String(mime).startsWith('image/'),
                });
            }
        } catch (error) {
            console.error('Erro ao selecionar documento:', error);
            showAlert('Erro', 'Não foi possível selecionar o ficheiro PDF ou imagem.');
        }
    };

    const pickFromGallery = async () => {
        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                showAlert('Permissão necessária', 'Autorize o acesso às imagens para anexar o contrato assinado.');
                return;
            }
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                quality: 0.85,
            });
            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                setSelectedFile({
                    uri: asset.uri,
                    rawFile: asset.file || null,
                    name: asset.fileName || `contrato_assinado_${Date.now()}.jpg`,
                    type: asset.mimeType || asset.file?.type || 'image/jpeg',
                    isImage: true,
                });
            }
        } catch (error) {
            console.error('Erro ao selecionar imagem:', error);
            showAlert('Erro', 'Não foi possível selecionar a imagem.');
        }
    };

    const pickFromCamera = async () => {
        try {
            const { status } = await ImagePicker.requestCameraPermissionsAsync();
            if (status !== 'granted') {
                showAlert('Permissão necessária', 'Autorize o acesso à câmara para fotografar o contrato assinado.');
                return;
            }
            const result = await ImagePicker.launchCameraAsync({
                mediaTypes: ['images'],
                quality: 0.85,
            });
            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                setSelectedFile({
                    uri: asset.uri,
                    rawFile: asset.file || null,
                    name: asset.fileName || `contrato_foto_${Date.now()}.jpg`,
                    type: asset.mimeType || 'image/jpeg',
                    isImage: true,
                });
            }
        } catch (error) {
            console.error('Erro ao tirar foto:', error);
            showAlert('Erro', 'Não foi possível captar a fotografia.');
        }
    };

    const handleUploadSignedContract = async () => {
        if (!creditId) return;
        if (!selectedFile?.uri && !selectedFile?.rawFile) {
            showAlert('Ficheiro em falta', 'Selecione o contrato assinado (PDF ou Imagem) antes de enviar.');
            return;
        }

        setUploading(true);
        try {
            const formData = new FormData();
            await appendFileToFormData(
                formData,
                'contractFile',
                selectedFile,
                selectedFile.name || 'contrato-assinado.pdf',
                selectedFile.type || 'application/pdf'
            );

            await api.post(
                `/credits/${creditId}/upload-signed-contract`,
                formData,
                getMultipartRequestConfig()
            );

            setSelectedFile(null);
            await fetchContractData();
            showAlert(
                'Contrato Enviado',
                'O seu contrato assinado foi enviado com sucesso e aguarda aprovação da microcrédito.'
            );
        } catch (error) {
            console.error('Erro ao enviar contrato assinado:', error);
            showAlert('Erro', error.response?.data?.message || 'Não foi possível enviar o contrato assinado.');
        } finally {
            setUploading(false);
        }
    };

    const handleDigitalSign = async () => {
        if (!creditId) return;
        setSigningDigital(true);
        try {
            await api.post(`/credits/${creditId}/sign-contract`, {
                method: 'digital_confirmation',
                timestamp: new Date().toISOString(),
            });
            await fetchContractData();
            showAlert('Sucesso', 'Contrato assinado digitalmente!');
            setTimeout(() => navigation.goBack(), 1500);
        } catch (error) {
            showAlert('Erro', error.response?.data?.message || 'Não foi possível processar a assinatura digital.');
        } finally {
            setSigningDigital(false);
        }
    };

    if (!creditId) {
        return (
            <View style={[styles.container, styles.centerBox]}>
                <Feather name="file-text" size={42} color="#64748b" />
                <Text style={[styles.title, { marginTop: 12, textAlign: 'center' }]}>Nenhum Contrato Selecionado</Text>
                <Text style={[styles.subtitle, { textAlign: 'center', marginBottom: 20 }]}>
                    Aceda a &quot;Meus Créditos&quot; para selecionar um contrato disponível.
                </Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.goBack()}>
                    <Text style={styles.primaryBtnText}>Voltar</Text>
                </TouchableOpacity>
            </View>
        );
    }

    if (loadingData) {
        return (
            <View style={[styles.container, styles.centerBox]}>
                <ActivityIndicator size="large" color="#1d4ed8" />
                <Text style={[styles.subtitle, { marginTop: 12 }]}>A carregar detalhes do contrato...</Text>
            </View>
        );
    }

    if (loadError) {
        return (
            <View style={[styles.container, styles.centerBox]}>
                <Feather name="alert-circle" size={40} color="#ef4444" />
                <Text style={[styles.title, { marginTop: 12, textAlign: 'center' }]}>Erro ao Carregar</Text>
                <Text style={[styles.subtitle, { textAlign: 'center', marginBottom: 18 }]}>{loadError}</Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={fetchContractData}>
                    <Text style={styles.primaryBtnText}>Tentar Novamente</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.title}>Contrato do Crédito</Text>
                <Text style={styles.subtitle}>
                    {contract?.contractNumber ? `${contract.contractNumber} · ` : ''}
                    {(credit?.approvedAmount || credit?.amount || 0).toLocaleString()} MT
                </Text>
            </View>

            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
                {isSignedApproved && (
                    <View style={[styles.statusBanner, styles.bannerSuccess]}>
                        <Feather name="check-circle" size={20} color="#059669" />
                        <View style={styles.bannerTextWrap}>
                            <Text style={[styles.bannerTitle, { color: '#065f46' }]}>Contrato Aprovado</Text>
                            <Text style={[styles.bannerSub, { color: '#047857' }]}>
                                O seu contrato foi validado e aprovado pela microcrédito.
                            </Text>
                        </View>
                    </View>
                )}

                {isPendingReview && (
                    <View style={[styles.statusBanner, styles.bannerWarning]}>
                        <Feather name="clock" size={20} color="#d97706" />
                        <View style={styles.bannerTextWrap}>
                            <Text style={[styles.bannerTitle, { color: '#92400e' }]}>Aguardando Aprovação</Text>
                            <Text style={[styles.bannerSub, { color: '#b45309' }]}>
                                Recebemos o ficheiro ({credit?.manualContractUpload?.fileName || contract?.signedFileName || 'contrato assinado'}). A instituição está a validar o documento.
                            </Text>
                        </View>
                    </View>
                )}

                {isRejected && (
                    <View style={[styles.statusBanner, styles.bannerDanger]}>
                        <Feather name="x-circle" size={20} color="#dc2626" />
                        <View style={styles.bannerTextWrap}>
                            <Text style={[styles.bannerTitle, { color: '#991b1b' }]}>Contrato Rejeitado — Reenvio Necessário</Text>
                            <Text style={[styles.bannerSub, { color: '#b91c1c' }]}>
                                {rejectionReason || 'Por favor baixe o contrato novamente, assine manualmente de forma legível e faça novo upload.'}
                            </Text>
                        </View>
                    </View>
                )}

                {/* Passo 1: Baixar Contrato */}
                <View style={styles.stepCard}>
                    <View style={styles.stepHeader}>
                        <View style={styles.stepBadge}><Text style={styles.stepBadgeText}>1</Text></View>
                        <Text style={styles.stepTitle}>Baixar Contrato (PDF)</Text>
                    </View>
                    <Text style={styles.stepDesc}>
                        Descarregue o contrato gerado para o seu dispositivo, imprima ou preencha e assine manualmente com a sua assinatura.
                    </Text>
                    <TouchableOpacity
                        style={[styles.downloadBtn, downloading && styles.btnDisabled]}
                        onPress={handleDownloadContract}
                        disabled={downloading}
                    >
                        {downloading ? (
                            <ActivityIndicator size="small" color="#1d4ed8" />
                        ) : (
                            <>
                                <Feather name="download" size={18} color="#1d4ed8" />
                                <Text style={styles.downloadBtnText}>Baixar Contrato em PDF</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>

                {/* Passo 2: Upload do Contrato Assinado */}
                {!isSignedApproved && (
                    <View style={styles.stepCard}>
                        <View style={styles.stepHeader}>
                            <View style={styles.stepBadge}><Text style={styles.stepBadgeText}>2</Text></View>
                            <Text style={styles.stepTitle}>
                                {isPendingReview ? 'Substituir Contrato Enviado (Opcional)' : 'Enviar Contrato Assinado'}
                            </Text>
                        </View>
                        <Text style={styles.stepDesc}>
                            Após assinar manualmente o contrato, faça o upload do documento digitalizado em formato <Text style={{ fontWeight: '700' }}>PDF</Text> ou <Text style={{ fontWeight: '700' }}>Imagem</Text> (JPG, PNG).
                        </Text>

                        <View style={styles.pickerRow}>
                            <TouchableOpacity style={styles.pickerBtn} onPress={pickPdfOrDocument} disabled={uploading}>
                                <Feather name="file-text" size={18} color="#334155" />
                                <Text style={styles.pickerBtnText}>PDF / Ficheiro</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.pickerBtn} onPress={pickFromGallery} disabled={uploading}>
                                <Feather name="image" size={18} color="#334155" />
                                <Text style={styles.pickerBtnText}>Galeria</Text>
                            </TouchableOpacity>
                            {Platform.OS !== 'web' && (
                                <TouchableOpacity style={styles.pickerBtn} onPress={pickFromCamera} disabled={uploading}>
                                    <Feather name="camera" size={18} color="#334155" />
                                    <Text style={styles.pickerBtnText}>Câmara</Text>
                                </TouchableOpacity>
                            )}
                        </View>

                        {selectedFile && (
                            <View style={styles.previewBox}>
                                {selectedFile.isImage && selectedFile.uri ? (
                                    <Image source={{ uri: selectedFile.uri }} style={styles.previewThumb} />
                                ) : (
                                    <View style={styles.pdfThumb}>
                                        <Feather name="file" size={24} color="#dc2626" />
                                    </View>
                                )}
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.previewName} numberOfLines={1}>{selectedFile.name}</Text>
                                    <Text style={styles.previewMeta}>{selectedFile.type}</Text>
                                </View>
                                <TouchableOpacity onPress={() => setSelectedFile(null)} style={styles.removeFileBtn}>
                                    <Feather name="x" size={18} color="#64748b" />
                                </TouchableOpacity>
                            </View>
                        )}

                        <TouchableOpacity
                            style={[styles.primaryBtn, (!selectedFile || uploading) && styles.btnDisabled]}
                            onPress={handleUploadSignedContract}
                            disabled={!selectedFile || uploading}
                        >
                            {uploading ? (
                                <ActivityIndicator color="#fff" />
                            ) : (
                                <>
                                    <Feather name="upload-cloud" size={18} color="#fff" />
                                    <Text style={styles.primaryBtnText}>Enviar Contrato Assinado</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                )}

                {contractStatus === 'pending_signature' && (
                    <View style={styles.digitalWrap}>
                        <TouchableOpacity
                            style={styles.secondaryDigitalBtn}
                            onPress={handleDigitalSign}
                            disabled={signingDigital}
                        >
                            {signingDigital ? (
                                <ActivityIndicator size="small" color="#334155" />
                            ) : (
                                <>
                                    <Feather name="edit-3" size={16} color="#334155" />
                                    <Text style={styles.secondaryDigitalText}>Confirmar Assinatura Digital Directa</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                )}
            </ScrollView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc' },
    centerBox: { justifyContent: 'center', alignItems: 'center', padding: 24 },
    header: {
        padding: 20,
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
    },
    title: { fontSize: 21, fontWeight: '800', color: '#0f172a', marginBottom: 4 },
    subtitle: { fontSize: 13, color: '#64748b', fontWeight: '500' },
    body: { flex: 1 },
    bodyContent: { padding: 16, paddingBottom: 40, gap: 14 },

    statusBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 12,
        padding: 14,
        borderRadius: 14,
        borderWidth: 1,
    },
    bannerSuccess: { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' },
    bannerWarning: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
    bannerDanger: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
    bannerTextWrap: { flex: 1 },
    bannerTitle: { fontSize: 14, fontWeight: '800', marginBottom: 3 },
    bannerSub: { fontSize: 12.5, lineHeight: 18 },

    stepCard: {
        backgroundColor: '#ffffff',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
    stepBadge: {
        width: 26,
        height: 26,
        borderRadius: 13,
        backgroundColor: '#1d4ed8',
        alignItems: 'center',
        justifyContent: 'center',
    },
    stepBadgeText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
    stepTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', flex: 1 },
    stepDesc: { fontSize: 13, color: '#475569', lineHeight: 19, marginBottom: 14 },

    downloadBtn: {
        height: 48,
        borderRadius: 12,
        backgroundColor: '#eff6ff',
        borderWidth: 1,
        borderColor: '#bfdbfe',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    downloadBtnText: { fontSize: 14, fontWeight: '700', color: '#1d4ed8' },

    pickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
    pickerBtn: {
        flex: 1,
        minWidth: 96,
        height: 44,
        borderRadius: 12,
        backgroundColor: '#f1f5f9',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 10,
    },
    pickerBtnText: { fontSize: 12.5, fontWeight: '600', color: '#334155' },

    previewBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 10,
        borderRadius: 12,
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#cbd5e1',
        marginBottom: 14,
    },
    previewThumb: { width: 44, height: 44, borderRadius: 8, backgroundColor: '#e2e8f0' },
    pdfThumb: {
        width: 44,
        height: 44,
        borderRadius: 8,
        backgroundColor: '#fee2e2',
        alignItems: 'center',
        justifyContent: 'center',
    },
    previewName: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
    previewMeta: { fontSize: 11, color: '#64748b', marginTop: 2 },
    removeFileBtn: { padding: 6 },

    primaryBtn: {
        height: 50,
        borderRadius: 12,
        backgroundColor: '#0f172a',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 16,
    },
    primaryBtnText: { color: '#ffffff', fontSize: 14.5, fontWeight: '700' },
    btnDisabled: { opacity: 0.55 },

    digitalWrap: { alignItems: 'center', marginTop: 4 },
    secondaryDigitalBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#cbd5e1',
        backgroundColor: '#ffffff',
    },
    secondaryDigitalText: { fontSize: 12.5, fontWeight: '600', color: '#334155' },
});

export default ContractSigner;
