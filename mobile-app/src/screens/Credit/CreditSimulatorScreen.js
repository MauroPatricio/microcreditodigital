import React, { useState, useCallback, useEffect } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    ScrollView,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Modal
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Slider from '@react-native-community/slider';
import { creditService } from '../../services';
import api from '../../services/api';
import { 
    Calendar, 
    ArrowRight, 
    DollarSign, 
    Activity, 
    Percent, 
    PieChart, 
    CheckCircle2, 
    Lock, 
    AlertCircle, 
    Check, 
    X,
    FileText,
    Shield,
    Clock,
    TrendingUp
} from 'lucide-react-native';
import { useAlert } from '../../context/AlertContext';

const REQUIRED_DOCS = [
    { type: 'identity_card', label: 'Bilhete de Identidade (Frente)' },
    { type: 'identity_back', label: 'Bilhete de Identidade (Verso)' },
    { type: 'nuit', label: 'NUIT' },
    { type: 'residence_proof', label: 'Comprovativo de Residência' },
    { type: 'income_proof', label: 'Extrato Bancário (3 Meses)' },
    { type: 'selfie', label: 'Selfie de Verificação' },
];

export default function CreditSimulatorScreen({ navigation }) {
    const { showAlert } = useAlert();

    // Opções de configuração da instituição e limite do cliente
    const [configLoading, setConfigLoading] = useState(true);
    const [clientLimit, setClientLimit] = useState(2000);
    const [clientTier, setClientTier] = useState('level_1');
    const [clientTierLabel, setClientTierLabel] = useState('Nível 1 — Novo Cliente');
    const [minAmount, setMinAmount] = useState(500);
    const [stepAmount, setStepAmount] = useState(100);
    const [availableTerms, setAvailableTerms] = useState([
        { days: 15, label: '15 Dias', active: true, interestRate: 10, feeRate: 0, fixedFee: 0 },
        { days: 21, label: '21 Dias', active: true, interestRate: 15, feeRate: 0, fixedFee: 0 }
    ]);

    // Parâmetros de simulação selecionados pelo cliente
    const [amount, setAmount] = useState('2000');
    const [selectedTermDays, setSelectedTermDays] = useState(15);
    const [simulation, setSimulation] = useState(null);
    const [simulating, setSimulating] = useState(false);

    // Verificação de documentos
    const [docsChecking, setDocsChecking] = useState(true);
    const [submittedDocTypes, setSubmittedDocTypes] = useState(new Set());

    // Modal de Resumo de Confirmação antes de submeter
    const [confirmModalVisible, setConfirmModalVisible] = useState(false);

    const checkDocumentsAndLoadOptions = async () => {
        try {
            setDocsChecking(true);
            const [authRes, optionsRes] = await Promise.all([
                api.get('/auth/me'),
                api.get('/credits/simulator-options')
            ]);

            // Documentos
            const user = authRes.data?.data?.user || authRes.data?.data || {};
            const userDocs = user.documents || authRes.data?.documents || [];
            const submittedSet = new Set(
                userDocs
                    .filter(d => d && (d.isVerified || !d.rejectionReason))
                    .map(d => d.type)
            );
            setSubmittedDocTypes(submittedSet);

            // Opções do Simulador Centralizado
            if (optionsRes.data?.success && optionsRes.data.data) {
                const opt = optionsRes.data.data;
                const limit = opt.clientLimit || 2000;
                setClientLimit(limit);
                setClientTier(opt.tier || 'level_1');
                setClientTierLabel(opt.tierLabel || 'Nível 1 — Novo Cliente');
                setMinAmount(opt.minAmount || 500);
                setStepAmount(opt.stepAmount || 100);

                if (Array.isArray(opt.terms) && opt.terms.length > 0) {
                    // No mobile o prazo de pagamento máximo são 21 dias (15 e 21 dias)
                    const mobileTerms = opt.terms.filter(t => Number(t.days) <= 21);
                    const finalTerms = mobileTerms.length > 0 ? mobileTerms : opt.terms.filter(t => Number(t.days) <= 21);
                    setAvailableTerms(finalTerms);
                    // Selecionar o primeiro termo ativo por padrão
                    const activeFirst = finalTerms.find(t => t.active) || finalTerms[0];
                    if (activeFirst) {
                        setSelectedTermDays(activeFirst.days);
                    }
                }

                // Ajustar montante inicial se exceder o limite
                const initial = opt.initialAmount || Math.min(2000, limit);
                setAmount(String(initial));
            }
        } catch (error) {
            console.error('Erro ao carregar opções do simulador:', error);
        } finally {
            setDocsChecking(false);
            setConfigLoading(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            checkDocumentsAndLoadOptions();
        }, [])
    );

    const submittedCount = REQUIRED_DOCS.filter(d => submittedDocTypes.has(d.type)).length;
    const allSubmitted = submittedCount === REQUIRED_DOCS.length;

    // Recalcular simulação sempre que o valor ou o prazo alterar (com debounce de 300ms)
    useEffect(() => {
        if (allSubmitted && !configLoading && amount) {
            const timer = setTimeout(() => {
                runSimulation();
            }, 300);
            return () => clearTimeout(timer);
        }
    }, [amount, selectedTermDays, allSubmitted, configLoading]);

    const runSimulation = async () => {
        const numAmount = parseFloat(amount);
        if (!numAmount || numAmount < minAmount) return;

        setSimulating(true);
        try {
            const res = await api.post('/credits/simulate', {
                amount: numAmount,
                term: selectedTermDays,
                periodicity: 'daily'
            });
            if (res.data?.success) {
                setSimulation(res.data.data);
            }
        } catch (err) {
            console.error('Erro ao calcular simulação:', err);
        } finally {
            setSimulating(false);
        }
    };

    const handleAmountChange = (text) => {
        const cleanText = text.replace(/[^0-9]/g, '');
        const val = parseFloat(cleanText) || 0;

        if (val > clientLimit) {
            setAmount(String(clientLimit));
            showAlert(
                'Limite Autorizado',
                `O valor máximo permitido para o seu perfil é ${clientLimit.toLocaleString('pt-MZ')} MT (${clientTierLabel}).`,
                undefined,
                'info'
            );
        } else {
            setAmount(cleanText);
        }
    };

    const handleSliderChange = (val) => {
        const clamped = Math.min(val, clientLimit);
        setAmount(String(Math.round(clamped / stepAmount) * stepAmount));
    };

    const handleOpenConfirmation = () => {
        if (!allSubmitted) {
            showAlert('Documentação Obrigatória', 'Submeta todos os 5 documentos no Centro de Documentação para poder solicitar crédito.', undefined, 'warning');
            return;
        }

        const numAmount = parseFloat(amount);
        if (!numAmount || numAmount < minAmount) {
            showAlert('Atenção', `O valor mínimo permitido é ${minAmount.toLocaleString('pt-MZ')} MT`, undefined, 'warning');
            return;
        }

        if (numAmount > clientLimit) {
            showAlert('Limite Excedido', `O valor solicitado excede o seu limite autorizado de ${clientLimit.toLocaleString('pt-MZ')} MT.`, undefined, 'warning');
            return;
        }

        setConfirmModalVisible(true);
    };

    const handleConfirmAndProceed = () => {
        setConfirmModalVisible(false);
        navigation.navigate('RequestCredit', {
            amount: parseFloat(amount),
            term: selectedTermDays,
            periodicity: 'daily',
            interestRate: simulation?.interestRate,
            totalPayable: simulation?.totalPayable,
            dueDate: simulation?.dueDate
        });
    };

    const currentTermConfig = availableTerms.find(t => t.days === selectedTermDays) || availableTerms[0];

    return (
        <KeyboardAvoidingView 
            style={{ flex: 1 }} 
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 20}
        >
            <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                {/* Cabeçalho */}
                <View style={styles.pageHeader}>
                    <Text style={styles.pageTitle}>Simulador de Crédito</Text>
                    <Text style={styles.pageSubtitle}>Escolha o montante e o prazo de pagamento.</Text>
                </View>

                {/* 1. Validação de Documentação */}
                {docsChecking ? (
                    <View style={styles.checkingCard}>
                        <ActivityIndicator size="small" color="#2563eb" />
                        <Text style={styles.checkingText}>A verificar requisitos de documentação...</Text>
                    </View>
                ) : !allSubmitted ? (
                    <View style={styles.lockedCard}>
                        <View style={styles.lockedHeaderRow}>
                            <View style={styles.lockedIconWrapper}>
                                <Lock size={22} color="#dc2626" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.lockedTitle}>Simulação Bloqueada</Text>
                                <Text style={styles.lockedSubtitle}>
                                    Para habilitar a simulação e pedido de crédito, é necessário submeter todos os 5 documentos obrigatórios para análise.
                                </Text>
                            </View>
                        </View>

                        {/* Checklist */}
                        <View style={styles.docChecklist}>
                            <View style={styles.checklistHeader}>
                                <Text style={styles.checklistTitle}>Estado dos Documentos</Text>
                                <Text style={styles.checklistCount}>{submittedCount} de {REQUIRED_DOCS.length} submetidos</Text>
                            </View>

                            {REQUIRED_DOCS.map((doc) => {
                                const isDone = submittedDocTypes.has(doc.type);
                                return (
                                    <View key={doc.type} style={styles.checkItemRow}>
                                        <View style={[styles.checkCircle, isDone ? styles.checkCircleDone : styles.checkCirclePending]}>
                                            {isDone ? (
                                                <Check size={12} color="#059669" strokeWidth={3} />
                                            ) : (
                                                <X size={12} color="#dc2626" strokeWidth={3} />
                                            )}
                                        </View>
                                        <Text style={[styles.checkItemLabel, isDone ? styles.checkItemLabelDone : styles.checkItemLabelPending]}>
                                            {doc.label}
                                        </Text>
                                        <Text style={[styles.checkItemBadge, isDone ? styles.checkItemBadgeDone : styles.checkItemBadgePending]}>
                                            {isDone ? 'Em Análise' : 'Falta Submeter'}
                                        </Text>
                                    </View>
                                );
                            })}
                        </View>

                        <TouchableOpacity
                            style={styles.goToDocsBtn}
                            onPress={() => navigation.navigate('DocumentCenter')}
                            activeOpacity={0.8}
                        >
                            <FileText size={18} color="#ffffff" />
                            <Text style={styles.goToDocsBtnText}>Submeter Documentos no Centro</Text>
                            <ArrowRight size={18} color="#ffffff" />
                        </TouchableOpacity>
                    </View>
                ) : (
                    /* Badge de Limite Autorizado e Nível do Cliente */
                    <View style={styles.clientLimitBadgeCard}>
                        <View style={styles.limitIconBox}>
                            <Shield size={20} color="#2563eb" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                <Text style={styles.limitBadgeTitle}>Limite Autorizado</Text>
                                <View style={styles.tierPill}>
                                    <Text style={styles.tierPillText}>{clientTierLabel}</Text>
                                </View>
                            </View>
                            <Text style={styles.limitBadgeAmount}>{(clientLimit || 0).toLocaleString('pt-MZ')} MT</Text>
                            <Text style={styles.limitBadgeHint}>Pagamentos pontuais aumentam o seu limite progressivamente.</Text>
                        </View>
                    </View>
                )}

                {/* 2. Formulário: Quanto Pretende Solicitar? */}
                <View style={[styles.formCard, !allSubmitted && styles.formCardDisabled]}>
                    <Text style={styles.sectionHeading}>Quanto pretende solicitar?</Text>

                    <View style={[styles.inputWrapper, !allSubmitted && { backgroundColor: '#f1f5f9' }]}>
                        <DollarSign size={22} color="#2563eb" style={styles.inputIcon} />
                        <TextInput
                            style={styles.input}
                            placeholder={`Ex: ${minAmount}`}
                            value={amount}
                            onChangeText={handleAmountChange}
                            keyboardType="numeric"
                            placeholderTextColor="#94a3b8"
                            editable={allSubmitted}
                        />
                        <Text style={styles.currencySuffix}>MT</Text>
                    </View>

                    {/* Slider de Seleção com limite máximo respeitado */}
                    <View style={styles.sliderContainer}>
                        <Slider
                            style={styles.slider}
                            minimumValue={minAmount}
                            maximumValue={clientLimit || 2000}
                            step={stepAmount}
                            value={parseFloat(amount) || minAmount}
                            onValueChange={handleSliderChange}
                            minimumTrackTintColor={allSubmitted ? '#2563eb' : '#94a3b8'}
                            maximumTrackTintColor="#e2e8f0"
                            thumbTintColor={allSubmitted ? '#2563eb' : '#94a3b8'}
                            disabled={!allSubmitted}
                        />
                        <View style={styles.sliderScale}>
                            <Text style={styles.scaleText}>{minAmount.toLocaleString('pt-MZ')} MT</Text>
                            <Text style={[styles.scaleText, { fontWeight: '800', color: '#2563eb' }]}>
                                Máx: {clientLimit.toLocaleString('pt-MZ')} MT
                            </Text>
                        </View>
                    </View>

                    {/* 3. Seleccione o Prazo de Pagamento: 15 ou 21 Dias (Máximo: 21 dias) */}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: 8 }}>
                        <Text style={styles.sectionHeading}>Seleccione o prazo de pagamento:</Text>
                        <Text style={{ fontSize: 12, color: '#64748b', fontWeight: '700' }}>Máx: 21 Dias</Text>
                    </View>

                    <View style={styles.termsGrid}>
                        {availableTerms.map((t) => {
                            const isSelected = selectedTermDays === t.days;
                            return (
                                <TouchableOpacity
                                    key={t.days}
                                    style={[
                                        styles.termCard,
                                        isSelected && styles.termCardSelected,
                                        !allSubmitted && { opacity: 0.6 }
                                    ]}
                                    onPress={() => { if (allSubmitted) setSelectedTermDays(t.days); }}
                                    activeOpacity={0.8}
                                    disabled={!allSubmitted}
                                >
                                    <View style={styles.termCardHeader}>
                                        <Clock size={16} color={isSelected ? '#ffffff' : '#2563eb'} />
                                        <Text style={[styles.termDaysText, isSelected && styles.termDaysTextSelected]}>
                                            {t.days} dias
                                        </Text>
                                    </View>
                                    <View style={[styles.termRateBadge, isSelected && styles.termRateBadgeSelected]}>
                                        <Text style={[styles.termRateText, isSelected && styles.termRateTextSelected]}>
                                            {t.interestRate}% juros
                                        </Text>
                                    </View>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {/* 4. Resumo Financeiro em Tempo Real */}
                    {simulation && allSubmitted && (
                        <View style={styles.financialSummaryBox}>
                            <View style={styles.summaryRow}>
                                <Text style={styles.summaryLabel}>Valor Solicitado:</Text>
                                <Text style={styles.summaryValue}>{(simulation.amount || 0).toLocaleString('pt-MZ')} MT</Text>
                            </View>

                            <View style={styles.summaryRow}>
                                <Text style={styles.summaryLabel}>Prazo:</Text>
                                <Text style={styles.summaryValue}>{simulation.term || selectedTermDays} Dias</Text>
                            </View>

                            <View style={styles.summaryRow}>
                                <Text style={styles.summaryLabel}>Taxa de Juros ({simulation.interestRate}%):</Text>
                                <Text style={styles.summaryValue}>+{(simulation.totalInterest || 0).toLocaleString('pt-MZ')} MT</Text>
                            </View>

                            {(simulation.fees || 0) > 0 && (
                                <View style={styles.summaryRow}>
                                    <Text style={styles.summaryLabel}>Encargos / Comissões:</Text>
                                    <Text style={styles.summaryValue}>+{(simulation.fees || 0).toLocaleString('pt-MZ')} MT</Text>
                                </View>
                            )}

                            {(simulation.taxes || 0) > 0 && (
                                <View style={styles.summaryRow}>
                                    <Text style={styles.summaryLabel}>Impostos:</Text>
                                    <Text style={styles.summaryValue}>+{(simulation.taxes || 0).toLocaleString('pt-MZ')} MT</Text>
                                </View>
                            )}

                            {/* Data da Simulação e Data Final de Pagamento */}
                            <View style={styles.summaryRow}>
                                <Text style={styles.summaryLabel}>Data da Simulação:</Text>
                                <Text style={styles.summaryValue}>Hoje ({new Date().toLocaleDateString('pt-MZ')})</Text>
                            </View>

                            {simulation.dueDate && (
                                <View style={styles.summaryRow}>
                                    <Text style={styles.summaryLabel}>Data Final de Pagamento:</Text>
                                    <Text style={[styles.summaryValue, { color: '#2563eb', fontWeight: '800' }]}>
                                        {new Date(simulation.dueDate).toLocaleDateString('pt-MZ')}
                                    </Text>
                                </View>
                            )}

                            <View style={styles.divider} />

                            <View style={styles.totalRow}>
                                <View>
                                    <Text style={styles.totalLabel}>Total a Reembolsar</Text>
                                    <Text style={styles.totalSub}>Pagamento único no vencimento</Text>
                                </View>
                                <Text style={styles.totalValue}>
                                    {(simulation.totalPayable || 0).toLocaleString('pt-MZ')} MT
                                </Text>
                            </View>

                            {/* Aviso de Cobrança Diária em Caso de Atraso */}
                            <View style={styles.lateFeeBanner}>
                                <AlertCircle size={15} color="#b45309" style={{ marginRight: 6, marginTop: 1 }} />
                                <Text style={styles.lateFeeBannerText}>
                                    <Text style={{ fontWeight: '800' }}>Aviso de Atraso:</Text> Caso não pague até {simulation.dueDate ? new Date(simulation.dueDate).toLocaleDateString('pt-MZ') : 'à data final'}, será cobrada uma taxa de <Text style={{ fontWeight: '800', color: '#b45309' }}>100 MT diários</Text> por atraso até à liquidação.
                                </Text>
                            </View>
                        </View>
                    )}

                    {/* 5. Botão "Solicitar Crédito" */}
                    <TouchableOpacity
                        style={[
                            styles.requestCreditBtn,
                            (!allSubmitted || simulating) && styles.requestCreditBtnDisabled
                        ]}
                        onPress={handleOpenConfirmation}
                        disabled={!allSubmitted || simulating}
                        activeOpacity={0.8}
                    >
                        {simulating ? (
                            <ActivityIndicator color="#ffffff" />
                        ) : !allSubmitted ? (
                            <>
                                <Lock size={18} color="#ffffff" />
                                <Text style={styles.requestCreditBtnText}>Submeta os Documentos para Desbloquear</Text>
                            </>
                        ) : (
                            <>
                                <Text style={styles.requestCreditBtnText}>Solicitar Crédito</Text>
                                <ArrowRight size={20} color="#ffffff" />
                            </>
                        )}
                    </TouchableOpacity>
                </View>

                {/* MODAL DE CONFIRMAÇÃO DAS CONDIÇÕES */}
                <Modal visible={confirmModalVisible} transparent={true} animationType="fade">
                    <View style={styles.modalBackdrop}>
                        <View style={styles.confirmModalCard}>
                            <View style={styles.confirmHeaderRow}>
                                <View style={styles.confirmIconBox}>
                                    <CheckCircle2 size={24} color="#2563eb" />
                                </View>
                                <Text style={styles.confirmTitle}>Resumo das Condições</Text>
                            </View>

                            <Text style={styles.confirmSubtitle}>
                                Reveja as condições do seu microcrédito antes de avançar para a formalização do pedido.
                            </Text>

                            <View style={styles.conditionsBox}>
                                <View style={styles.conditionRow}>
                                    <Text style={styles.conditionLabel}>Montante Solicitado</Text>
                                    <Text style={styles.conditionValue}>{(simulation?.amount || parseFloat(amount) || 0).toLocaleString('pt-MZ')} MT</Text>
                                </View>
                                <View style={styles.conditionRow}>
                                    <Text style={styles.conditionLabel}>Prazo de Reembolso</Text>
                                    <Text style={styles.conditionValue}>{selectedTermDays} Dias</Text>
                                </View>
                                <View style={styles.conditionRow}>
                                    <Text style={styles.conditionLabel}>Taxa de Juros</Text>
                                    <Text style={styles.conditionValue}>{simulation?.interestRate || currentTermConfig?.interestRate}%</Text>
                                </View>
                                <View style={styles.conditionRow}>
                                    <Text style={styles.conditionLabel}>Juros + Encargos</Text>
                                    <Text style={styles.conditionValue}>
                                        {(((simulation?.totalInterest || 0) + (simulation?.fees || 0))).toLocaleString('pt-MZ')} MT
                                    </Text>
                                </View>
                                <View style={styles.conditionRow}>
                                    <Text style={styles.conditionLabel}>Data de Solicitação</Text>
                                    <Text style={styles.conditionValue}>Hoje ({new Date().toLocaleDateString('pt-MZ')})</Text>
                                </View>
                                <View style={styles.conditionRow}>
                                    <Text style={styles.conditionLabel}>Data Final de Pagamento</Text>
                                    <Text style={[styles.conditionValue, { color: '#2563eb', fontWeight: '800' }]}>
                                        {simulation?.dueDate ? new Date(simulation.dueDate).toLocaleDateString('pt-MZ') : `${selectedTermDays} dias após aprovação`}
                                    </Text>
                                </View>
                                <View style={[styles.conditionRow, { borderBottomWidth: 0, paddingTop: 8 }]}>
                                    <Text style={[styles.conditionLabel, { fontWeight: '800', color: '#1e293b' }]}>Total a Reembolsar</Text>
                                    <Text style={[styles.conditionValue, { fontWeight: '900', color: '#059669', fontSize: 17 }]}>
                                        {(simulation?.totalPayable || 0).toLocaleString('pt-MZ')} MT
                                    </Text>
                                </View>
                            </View>

                            {/* Aviso de Penalização por Atraso no Modal */}
                            <View style={styles.modalLateFeeCard}>
                                <AlertCircle size={15} color="#b45309" style={{ marginRight: 6, marginTop: 1 }} />
                                <Text style={styles.modalLateFeeText}>
                                    Caso não liquide até à data final, será cobrada uma taxa de <Text style={{ fontWeight: '800', color: '#b45309' }}>100 MT diários</Text> pelo atraso.
                                </Text>
                            </View>

                            <View style={styles.confirmActionsRow}>
                                <TouchableOpacity
                                    style={styles.cancelBtn}
                                    onPress={() => setConfirmModalVisible(false)}
                                    activeOpacity={0.8}
                                >
                                    <Text style={styles.cancelBtnText}>Voltar</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={styles.proceedBtn}
                                    onPress={handleConfirmAndProceed}
                                    activeOpacity={0.8}
                                >
                                    <Text style={styles.proceedBtnText}>Confirmar e Avançar</Text>
                                    <ArrowRight size={16} color="#ffffff" />
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc' },
    scrollContent: { padding: 20, paddingBottom: 120 },

    pageHeader: { marginBottom: 16, marginTop: 6 },
    pageTitle: { fontSize: 28, fontWeight: '900', color: '#0f172a', letterSpacing: -0.5 },
    pageSubtitle: { fontSize: 14, color: '#64748b', marginTop: 4 },

    checkingCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#eff6ff',
        padding: 14,
        borderRadius: 16,
        marginBottom: 16
    },
    checkingText: { fontSize: 13, color: '#2563eb', fontWeight: '600' },

    lockedCard: {
        backgroundColor: '#ffffff',
        borderRadius: 22,
        padding: 20,
        marginBottom: 20,
        borderWidth: 1,
        borderColor: '#fee2e2',
        shadowColor: '#dc2626',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
        elevation: 3
    },
    lockedHeaderRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 14,
        marginBottom: 16
    },
    lockedIconWrapper: {
        width: 44,
        height: 44,
        borderRadius: 14,
        backgroundColor: '#fee2e2',
        alignItems: 'center',
        justifyContent: 'center'
    },
    lockedTitle: { fontSize: 17, fontWeight: '800', color: '#991b1b', marginBottom: 4 },
    lockedSubtitle: { fontSize: 13, color: '#64748b', lineHeight: 18 },

    docChecklist: {
        backgroundColor: '#f8fafc',
        borderRadius: 16,
        padding: 14,
        borderWidth: 1,
        borderColor: '#f1f5f9',
        marginBottom: 16,
        gap: 10
    },
    checklistHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
        paddingBottom: 8,
        marginBottom: 4
    },
    checklistTitle: { fontSize: 13, fontWeight: '700', color: '#334155' },
    checklistCount: { fontSize: 12, fontWeight: '800', color: '#2563eb' },
    checkItemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    checkCircle: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    checkCircleDone: { backgroundColor: '#d1fae5' },
    checkCirclePending: { backgroundColor: '#fee2e2' },
    checkItemLabel: { flex: 1, fontSize: 13, fontWeight: '600' },
    checkItemLabelDone: { color: '#1e293b' },
    checkItemLabelPending: { color: '#64748b' },
    checkItemBadge: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
    checkItemBadgeDone: { backgroundColor: '#fef3c7', color: '#b45309' },
    checkItemBadgePending: { backgroundColor: '#fee2e2', color: '#b91c1c' },

    goToDocsBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        backgroundColor: '#2563eb',
        paddingVertical: 14,
        borderRadius: 14,
        shadowColor: '#2563eb',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
        elevation: 3
    },
    goToDocsBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },

    /* Card de Limite Autorizado */
    clientLimitBadgeCard: {
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#bfdbfe',
        borderRadius: 20,
        padding: 18,
        marginBottom: 18,
        flexDirection: 'row',
        gap: 14,
        shadowColor: '#2563eb',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 10,
        elevation: 2
    },
    limitIconBox: {
        width: 44,
        height: 44,
        borderRadius: 14,
        backgroundColor: '#eff6ff',
        alignItems: 'center',
        justifyContent: 'center'
    },
    limitBadgeTitle: { fontSize: 13, fontWeight: '700', color: '#64748b' },
    tierPill: { backgroundColor: '#dbeafe', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
    tierPillText: { fontSize: 11, fontWeight: '800', color: '#1d4ed8' },
    limitBadgeAmount: { fontSize: 24, fontWeight: '900', color: '#1e40af', marginTop: 2 },
    limitBadgeHint: { fontSize: 12, color: '#64748b', marginTop: 4 },

    /* Formulário */
    formCard: {
        backgroundColor: '#ffffff',
        borderRadius: 22,
        padding: 22,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.04,
        shadowRadius: 10,
        elevation: 2,
        borderWidth: 1,
        borderColor: '#f1f5f9'
    },
    formCardDisabled: { opacity: 0.75 },
    sectionHeading: { fontSize: 15, fontWeight: '800', color: '#1e293b', marginBottom: 12 },

    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f8fafc',
        borderWidth: 1.5,
        borderColor: '#e2e8f0',
        borderRadius: 16,
        paddingHorizontal: 16,
        marginBottom: 18
    },
    inputIcon: { marginRight: 8 },
    input: { flex: 1, paddingVertical: 14, fontSize: 22, fontWeight: '800', color: '#0f172a' },
    currencySuffix: { fontSize: 16, fontWeight: '800', color: '#64748b' },

    sliderContainer: { marginBottom: 20 },
    slider: { width: '100%', height: 40 },
    sliderScale: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10, marginTop: -4 },
    scaleText: { fontSize: 12, color: '#94a3b8', fontWeight: '600' },

    /* Prazos (15, 21, 30 dias) */
    termsGrid: { flexDirection: 'row', gap: 10, marginBottom: 20 },
    termCard: {
        flex: 1,
        paddingVertical: 14,
        paddingHorizontal: 8,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: '#e2e8f0',
        backgroundColor: '#f8fafc',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6
    },
    termCardSelected: {
        backgroundColor: '#2563eb',
        borderColor: '#2563eb',
        shadowColor: '#2563eb',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
        elevation: 4
    },
    termCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    termDaysText: { fontSize: 14, fontWeight: '800', color: '#1e293b' },
    termDaysTextSelected: { color: '#ffffff' },
    termRateBadge: { backgroundColor: '#eff6ff', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
    termRateBadgeSelected: { backgroundColor: 'rgba(255,255,255,0.25)' },
    termRateText: { fontSize: 11, fontWeight: '700', color: '#2563eb' },
    termRateTextSelected: { color: '#ffffff' },

    /* Resumo Financeiro */
    financialSummaryBox: {
        backgroundColor: '#f8fafc',
        borderRadius: 18,
        padding: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginBottom: 20,
        gap: 8
    },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    summaryLabel: { fontSize: 13, color: '#64748b', fontWeight: '500' },
    summaryValue: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
    divider: { height: 1, backgroundColor: '#e2e8f0', marginVertical: 6 },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 2 },
    totalLabel: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
    totalSub: { fontSize: 11, color: '#64748b' },
    totalValue: { fontSize: 22, fontWeight: '900', color: '#059669' },

    lateFeeBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: '#fffbeb',
        padding: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#fde68a',
        marginTop: 6,
    },
    lateFeeBannerText: {
        flex: 1,
        fontSize: 12,
        color: '#92400e',
        lineHeight: 16,
    },

    modalLateFeeCard: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: '#fffbeb',
        padding: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#fde68a',
        marginTop: 10,
        marginBottom: 4,
    },
    modalLateFeeText: {
        flex: 1,
        fontSize: 12,
        color: '#92400e',
        lineHeight: 16,
    },

    requestCreditBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#2563eb',
        paddingVertical: 16,
        borderRadius: 16,
        gap: 10,
        shadowColor: '#2563eb',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
        elevation: 4
    },
    requestCreditBtnDisabled: {
        backgroundColor: '#94a3b8',
        shadowOpacity: 0,
        elevation: 0
    },
    requestCreditBtnText: { color: '#ffffff', fontSize: 16, fontWeight: '800' },

    /* Modal de Confirmação */
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        justifyContent: 'center',
        padding: 24
    },
    confirmModalCard: {
        backgroundColor: '#ffffff',
        borderRadius: 24,
        padding: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.15,
        shadowRadius: 20,
        elevation: 10
    },
    confirmHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
    confirmIconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#eff6ff', alignItems: 'center', justifyContent: 'center' },
    confirmTitle: { fontSize: 20, fontWeight: '900', color: '#1e293b' },
    confirmSubtitle: { fontSize: 13, color: '#64748b', marginBottom: 16, lineHeight: 18 },

    conditionsBox: {
        backgroundColor: '#f8fafc',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginBottom: 20,
        gap: 8
    },
    conditionRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
    conditionLabel: { fontSize: 13, color: '#64748b', fontWeight: '500' },
    conditionValue: { fontSize: 14, fontWeight: '700', color: '#1e293b' },

    confirmActionsRow: { flexDirection: 'row', gap: 12 },
    cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', alignItems: 'center' },
    cancelBtnText: { color: '#64748b', fontWeight: '700', fontSize: 14 },
    proceedBtn: { flex: 2, backgroundColor: '#2563eb', paddingVertical: 14, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    proceedBtnText: { color: '#ffffff', fontWeight: '800', fontSize: 14 }
});
