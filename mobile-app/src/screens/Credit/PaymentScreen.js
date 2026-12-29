import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { paymentService, ocrService } from '../../services';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Upload, FileText, Smartphone, CheckCircle, ScanLine, AlertTriangle } from 'lucide-react-native';
import { useAlert } from '../../context/AlertContext';
import { appendFileToFormData } from '../../utils/webUpload';

export default function PaymentScreen({ route, navigation }) {
    const { creditId, installmentId, amount } = route.params;
    const { user } = useAuth();
    const { showAlert } = useAlert();
    const [amountToPay, setAmountToPay] = useState(amount ? amount.toString() : '');
    const [transactionId, setTransactionId] = useState('');
    const [paymentMethod, setPaymentMethod] = useState('mpesa');
    const [mpesaMode, setMpesaMode] = useState('c2b'); // 'c2b' | 'receipt'
    const [mpesaPhone, setMpesaPhone] = useState(user?.phone || '');
    const [c2bSuccess, setC2bSuccess] = useState(null);
    const [loading, setLoading] = useState(false);

    const [receiptFile, setReceiptFile] = useState(null);
    const [ocrLoading, setOcrLoading] = useState(false);
    const [ocrResult, setOcrResult] = useState(null);
    const receiptUri = receiptFile?.uri || null;

    const runReceiptOcr = async (fileObj) => {
        if (!fileObj) return;
        setOcrLoading(true);
        setOcrResult(null);
        try {
            const res = await ocrService.extractDocumentOcr(fileObj, 'receipt');
            setOcrResult(res);
            const f = res?.fields || {};
            if (f.transactionId && !transactionId) {
                setTransactionId(f.transactionId);
            }
            if (f.paymentMethod && ['mpesa', 'emola', 'bank_transfer'].includes(f.paymentMethod)) {
                setPaymentMethod(f.paymentMethod);
                if (f.paymentMethod === 'mpesa') setMpesaMode('receipt');
            }
            if (f.amount && (!amountToPay || Number(amountToPay) <= 0)) {
                setAmountToPay(String(f.amount));
            }
        } catch (err) {
            console.warn('Falha OCR comprovativo:', err?.message || err);
        } finally {
            setOcrLoading(false);
        }
    };

    const pickFromCamera = async () => {
        try {
            const { status } = await ImagePicker.requestCameraPermissionsAsync();
            if (status !== 'granted') {
                showAlert('Permissão necessária', 'Autorize o acesso à câmara para fotografar o comprovativo.');
                return;
            }
            const result = await ImagePicker.launchCameraAsync({
                mediaTypes: ['images'],
                quality: 0.85,
            });
            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                const fileObj = {
                    uri: asset.uri,
                    rawFile: asset.file || null,
                    name: asset.fileName || `receipt_${Date.now()}.jpg`,
                    type: asset.mimeType || asset.file?.type || 'image/jpeg',
                };
                setReceiptFile(fileObj);
                runReceiptOcr(fileObj);
            }
        } catch (error) {
            console.error('Erro ao fotografar comprovativo:', error);
            showAlert('Erro', 'Não foi possível capturar a fotografia.');
        }
    };

    const pickFromGallery = async () => {
        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                showAlert('Permissão necessária', 'Autorize o acesso à galeria para anexar o comprovativo.');
                return;
            }
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                quality: 0.85,
            });
            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                const fileObj = {
                    uri: asset.uri,
                    rawFile: asset.file || null,
                    name: asset.fileName || `receipt_${Date.now()}.jpg`,
                    type: asset.mimeType || asset.file?.type || 'image/jpeg',
                };
                setReceiptFile(fileObj);
                runReceiptOcr(fileObj);
            }
        } catch (error) {
            console.error('Erro ao selecionar imagem:', error);
            showAlert('Erro', 'Não foi possível selecionar a imagem.');
        }
    };

    const pickDocument = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['image/*', 'application/pdf'],
                copyToCacheDirectory: true,
            });
            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                const fileObj = {
                    uri: asset.uri,
                    rawFile: asset.file || null,
                    name: asset.name || `receipt_${Date.now()}.pdf`,
                    type: asset.mimeType || asset.file?.type || 'application/pdf',
                };
                setReceiptFile(fileObj);
                runReceiptOcr(fileObj);
            }
        } catch (error) {
            console.error('Erro ao selecionar ficheiro:', error);
            showAlert('Erro', 'Não foi possível selecionar o documento.');
        }
    };

    const handleSelectReceipt = () => {
        const actions = [];
        if (Platform.OS !== 'web') {
            actions.push({ text: 'Câmara (Fotografar)', onPress: pickFromCamera });
        }
        actions.push({ text: 'Galeria (Foto)', onPress: pickFromGallery });
        actions.push({ text: 'Documento (PDF/Img)', onPress: pickDocument });
        actions.push({ text: 'Cancelar', style: 'cancel' });
        showAlert('Selecionar Comprovativo', 'Escolha como pretende anexar o comprovativo:', actions);
    };

    const handleSubmit = async () => {
        const numericAmount = Number(amountToPay);
        if (!amountToPay || Number.isNaN(numericAmount) || numericAmount <= 0) {
            showAlert('Erro', 'Por favor preencha um valor válido superior a 0 MT.');
            return;
        }

        if (paymentMethod === 'mpesa' && mpesaMode === 'c2b') {
            const cleanPhone = String(mpesaPhone || '').trim();
            if (!cleanPhone) {
                showAlert('Erro', 'Informe o número M-Pesa (84 ou 85) para receber o pedido de confirmação.');
                return;
            }
            setLoading(true);
            setC2bSuccess(null);
            try {
                const res = await api.post('/payments/mpesa/c2b', {
                    creditId,
                    installmentId: installmentId || null,
                    amount: numericAmount,
                    customerNumber: cleanPhone,
                });
                const txId = res.data?.data?.mpesa?.transactionId || res.data?.data?.payment?.transactionId || '';
                setC2bSuccess({
                    transactionId: txId,
                    message: res.data?.message || 'Pedido M-Pesa C2B enviado para o seu telemóvel!',
                });
                showAlert(
                    'Pedido M-Pesa Enviado',
                    `${res.data?.message || 'Confirme o pagamento com o seu PIN no telemóvel.'}${txId ? `\n\nReferência: ${txId}` : ''}`,
                    [{ text: 'OK', onPress: () => navigation.goBack() }]
                );
            } catch (error) {
                showAlert('Erro M-Pesa', error.response?.data?.message || 'Falha ao iniciar pagamento M-Pesa C2B.');
            } finally {
                setLoading(false);
            }
            return;
        }

        if (!receiptFile?.uri && !receiptFile?.rawFile) {
            showAlert('Erro', 'Por favor anexe o comprovativo do pagamento antes de submeter.');
            return;
        }

        setLoading(true);
        try {
            const formData = new FormData();
            formData.append('creditId', creditId);
            if (installmentId) formData.append('installmentId', installmentId);
            formData.append('amount', String(numericAmount));
            formData.append('paymentMethod', paymentMethod);
            if (transactionId.trim()) {
                formData.append('transactionId', transactionId.trim());
            }
            await appendFileToFormData(formData, 'receipt', receiptFile, receiptFile.name, receiptFile.type);

            await paymentService.submitPayment(formData);

            showAlert('Sucesso', 'Comprovativo enviado com sucesso! Está em análise.', [
                { text: 'OK', onPress: () => navigation.goBack() }
            ]);
        } catch (error) {
            showAlert('Erro', error.response?.data?.message || 'Falha ao enviar comprovativo.');
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <ScrollView style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.title}>Submeter Comprovativo</Text>
                <Text style={styles.subtitle}>Envie os dados do seu pagamento para verificação.</Text>
            </View>

            <View style={styles.formGroup}>
                <Text style={styles.label}>Valor Pago (MT)</Text>
                <TextInput
                    style={styles.input}
                    value={amountToPay}
                    onChangeText={setAmountToPay}
                    keyboardType="numeric"
                    placeholder="Ex: 5000"
                />
            </View>

            <View style={styles.formGroup}>
                <Text style={styles.label}>Método de Pagamento</Text>
                <View style={styles.methodContainer}>
                    <TouchableOpacity 
                        style={[styles.methodBtn, paymentMethod === 'mpesa' && styles.methodBtnActive]}
                        onPress={() => setPaymentMethod('mpesa')}
                    >
                        <Text style={[styles.methodText, paymentMethod === 'mpesa' && styles.methodTextActive]}>M-Pesa</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                        style={[styles.methodBtn, paymentMethod === 'emola' && styles.methodBtnActive]}
                        onPress={() => setPaymentMethod('emola')}
                    >
                        <Text style={[styles.methodText, paymentMethod === 'emola' && styles.methodTextActive]}>e-Mola</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                        style={[styles.methodBtn, paymentMethod === 'bank_transfer' && styles.methodBtnActive]}
                        onPress={() => setPaymentMethod('bank_transfer')}
                    >
                        <Text style={[styles.methodText, paymentMethod === 'bank_transfer' && styles.methodTextActive]}>Bancário</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {paymentMethod === 'mpesa' && (
                <View style={styles.formGroup}>
                    <Text style={styles.label}>Modo de Pagamento M-Pesa</Text>
                    <View style={styles.modeRow}>
                        <TouchableOpacity
                            style={[styles.modeBtn, mpesaMode === 'c2b' && styles.modeBtnActive]}
                            onPress={() => setMpesaMode('c2b')}
                        >
                            <Smartphone size={16} color={mpesaMode === 'c2b' ? '#fff' : '#334155'} />
                            <Text style={[styles.modeText, mpesaMode === 'c2b' && styles.modeTextActive]}>
                                Pagar Agora (M-Pesa C2B)
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.modeBtn, mpesaMode === 'receipt' && styles.modeBtnActive]}
                            onPress={() => setMpesaMode('receipt')}
                        >
                            <Upload size={16} color={mpesaMode === 'receipt' ? '#fff' : '#334155'} />
                            <Text style={[styles.modeText, mpesaMode === 'receipt' && styles.modeTextActive]}>
                                Enviar Comprovativo
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            )}

            {paymentMethod === 'mpesa' && mpesaMode === 'c2b' ? (
                <View style={styles.c2bCard}>
                    <Text style={styles.label}>Número M-Pesa (84 ou 85)</Text>
                    <TextInput
                        style={styles.input}
                        value={mpesaPhone}
                        onChangeText={setMpesaPhone}
                        keyboardType="phone-pad"
                        placeholder="Ex: 840000000 ou 258840000000"
                    />
                    <Text style={styles.c2bHint}>
                        Receberá um aviso no seu telemóvel para confirmar o débito com o PIN M-Pesa.
                    </Text>
                    {c2bSuccess && (
                        <View style={styles.c2bSuccessBox}>
                            <CheckCircle size={18} color="#059669" />
                            <Text style={styles.c2bSuccessText}>
                                {c2bSuccess.message} {c2bSuccess.transactionId ? `(Ref: ${c2bSuccess.transactionId})` : ''}
                            </Text>
                        </View>
                    )}
                </View>
            ) : (
                <View style={styles.formGroup}>
                    <Text style={styles.label}>Comprovativo</Text>
                    <TouchableOpacity style={styles.uploadBtn} onPress={handleSelectReceipt}>
                        {receiptUri ? (
                            <View style={{ alignItems: 'center' }}>
                                <FileText size={32} color="#10b981" />
                                <Text style={styles.uploadBtnText}>Comprovativo anexado (toque para trocar)</Text>
                            </View>
                        ) : (
                            <View style={{ alignItems: 'center' }}>
                                <Upload size={32} color="#94a3b8" />
                                <Text style={styles.uploadBtnText}>Carregar Imagem/PDF (com leitura OCR)</Text>
                            </View>
                        )}
                    </TouchableOpacity>

                    {ocrLoading && (
                        <View style={styles.ocrBox}>
                            <ActivityIndicator size="small" color="#1d4ed8" />
                            <Text style={styles.ocrBoxText}>A ler referência e valor do comprovativo...</Text>
                        </View>
                    )}

                    {!ocrLoading && ocrResult && (
                        <View style={[styles.ocrBox, { borderColor: ocrResult.fields?.transactionId || ocrResult.fields?.amount ? '#10b981' : '#f59e0b', flexDirection: 'column', alignItems: 'stretch' }]}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <ScanLine size={15} color="#0f172a" />
                                <Text style={{ fontSize: 12, fontWeight: '700', color: (!ocrResult.success || (ocrResult.warnings && ocrResult.warnings.length > 0)) ? '#b91c1c' : '#0f172a', flex: 1 }}>
                                    {(!ocrResult.success || (ocrResult.warnings && ocrResult.warnings.length > 0))
                                        ? 'Erro na validação do OCR'
                                        : `OCR: ${ocrResult.engineLabel}`}
                                </Text>
                            </View>
                            {ocrResult.fields?.transactionId ? (
                                <Text style={styles.ocrDetailText}>Ref detectada: {ocrResult.fields.transactionId}</Text>
                            ) : null}
                            {ocrResult.fields?.amount ? (
                                <View style={{ marginTop: 4 }}>
                                    <Text style={styles.ocrDetailText}>Valor detectado: {Number(ocrResult.fields.amount).toLocaleString()} MT</Text>
                                    {Math.abs(Number(ocrResult.fields.amount) - Number(amountToPay || 0)) > 0.01 && (
                                        <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
                                                <AlertTriangle size={14} color="#d97706" />
                                                <Text style={{ fontSize: 11.5, color: '#92400e', flex: 1 }}>Valor difere do digitado.</Text>
                                            </View>
                                            <TouchableOpacity
                                                style={styles.useAmountBtn}
                                                onPress={() => setAmountToPay(String(ocrResult.fields.amount))}
                                            >
                                                <Text style={styles.useAmountBtnText}>Usar {ocrResult.fields.amount} MT</Text>
                                            </TouchableOpacity>
                                        </View>
                                    )}
                                </View>
                            ) : null}
                            {ocrResult.warnings?.map((w, idx) => (
                                <Text key={idx} style={{ fontSize: 11, color: '#92400e', marginTop: 4 }}>• {w}</Text>
                            ))}
                        </View>
                    )}

                    <View style={{ marginTop: 14 }}>
                        <Text style={styles.label}>Referência / ID da Transacção (Opcional)</Text>
                        <TextInput
                            style={styles.input}
                            value={transactionId}
                            onChangeText={setTransactionId}
                            placeholder="Preenchido automaticamente pelo OCR ou digite aqui"
                            autoCapitalize="characters"
                        />
                    </View>
                </View>
            )}

            <TouchableOpacity
                style={[styles.submitBtn, paymentMethod === 'mpesa' && mpesaMode === 'c2b' && { backgroundColor: '#ef4444' }]}
                onPress={handleSubmit}
                disabled={loading}
            >
                {loading ? (
                    <ActivityIndicator color="#fff" />
                ) : (
                    <Text style={styles.submitBtnText}>
                        {paymentMethod === 'mpesa' && mpesaMode === 'c2b' ? 'Pagar com M-Pesa Agora' : 'Enviar Pagamento'}
                    </Text>
                )}
            </TouchableOpacity>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f4f7fb', padding: 20 },
    header: { marginBottom: 24 },
    title: { fontSize: 24, fontWeight: '800', color: '#1e293b' },
    subtitle: { fontSize: 14, color: '#64748b', marginTop: 4 },
    
    formGroup: { marginBottom: 20 },
    label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 8 },
    input: { backgroundColor: '#fff', padding: 16, borderRadius: 16, fontSize: 16, color: '#1e293b', elevation: 1 },
    
    methodContainer: { flexDirection: 'row', gap: 10 },
    methodBtn: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', elevation: 1, borderWidth: 1, borderColor: 'transparent' },
    methodBtnActive: { borderColor: '#3b82f6', backgroundColor: '#eff6ff' },
    methodText: { fontSize: 14, fontWeight: '600', color: '#64748b' },
    methodTextActive: { color: '#3b82f6' },

    uploadBtn: { backgroundColor: '#fff', borderStyle: 'dashed', borderWidth: 2, borderColor: '#cbd5e1', padding: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    uploadBtnText: { marginTop: 12, fontSize: 14, color: '#64748b', fontWeight: '500' },

    modeRow: { flexDirection: 'row', gap: 10 },
    modeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0' },
    modeBtnActive: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
    modeText: { fontSize: 12.5, fontWeight: '700', color: '#334155', textAlign: 'center' },
    modeTextActive: { color: '#ffffff' },
    c2bCard: { marginBottom: 20, backgroundColor: '#fff', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#fecaca' },
    c2bHint: { fontSize: 12, color: '#64748b', marginTop: 8, lineHeight: 17 },
    c2bSuccessBox: { marginTop: 12, padding: 10, borderRadius: 10, backgroundColor: '#ecfdf5', flexDirection: 'row', alignItems: 'center', gap: 8 },
    c2bSuccessText: { flex: 1, fontSize: 12.5, color: '#065f46', fontWeight: '600' },

    submitBtn: { backgroundColor: '#3b82f6', padding: 18, borderRadius: 16, alignItems: 'center', marginTop: 10, marginBottom: 40 },
    submitBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

    ocrBox: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', flexDirection: 'row', alignItems: 'center', gap: 8 },
    ocrBoxText: { fontSize: 12.5, color: '#334155', flex: 1 },
    ocrDetailText: { fontSize: 12, color: '#065f46', fontWeight: '600', marginTop: 3 },
    useAmountBtn: { backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#3b82f6', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
    useAmountBtnText: { fontSize: 11.5, color: '#1d4ed8', fontWeight: '700' },
});
