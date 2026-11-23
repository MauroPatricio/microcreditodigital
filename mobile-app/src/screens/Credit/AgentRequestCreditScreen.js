import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
    ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import api from '../../services/api';
import { useAlert } from '../../context/AlertContext';
import {
    DollarSign,
    Calendar,
    Clock,
    AlertCircle,
    CheckCircle,
    Shield,
    ArrowLeft,
    TrendingUp,
    FileText,
    User
} from 'lucide-react-native';

export default function AgentRequestCreditScreen({ route, navigation }) {
    const { client } = route.params || {};
    const { showAlert } = useAlert();

    const [loadingOptions, setLoadingOptions] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    // Options from backend
    const [simulatorConfig, setSimulatorConfig] = useState({
        clientLimit: 2000,
        minAmount: 500,
        initialAmount: 2000,
        maxAmount: 20000,
        stepAmount: 100,
        terms: [
            { days: 15, label: '15 Dias', interestRate: 10, active: true },
            { days: 21, label: '21 Dias', interestRate: 15, active: true },
            { days: 30, label: '30 Dias', interestRate: 20, active: true }
        ],
        dailyLateFee: 100,
        currency: 'MT'
    });

    // Form state
    const [amount, setAmount] = useState('2000');
    const [selectedTerm, setSelectedTerm] = useState(21);
    const [purpose, setPurpose] = useState('Capital de Giro / Comércio');

    useEffect(() => {
        loadSimulatorOptions();
    }, []);

    const loadSimulatorOptions = async () => {
        try {
            const res = await api.get('/credits/simulator-options');
            if (res.data && res.data.success) {
                const data = res.data.data;
                const terms = (data.terms || []).filter((t) => t.active);
                setSimulatorConfig({
                    clientLimit: client?.creditLimit?.effectiveLimit || data.clientLimit || 2000,
                    minAmount: data.minAmount || 500,
                    initialAmount: data.initialAmount || 2000,
                    maxAmount: data.maxAmount || 20000,
                    stepAmount: data.stepAmount || 100,
                    terms: terms.length > 0 ? terms : [
                        { days: 15, label: '15 Dias', interestRate: 10 },
                        { days: 21, label: '21 Dias', interestRate: 15 }
                    ],
                    dailyLateFee: data.dailyLateFee || 100,
                    currency: data.currency || 'MT'
                });

                if (terms.length > 0) {
                    const defaultTerm = terms.find((t) => t.days === 21) || terms[0];
                    setSelectedTerm(defaultTerm.days);
                }

                const initialVal = Math.min(
                    data.initialAmount || 2000,
                    client?.creditLimit?.effectiveLimit || data.clientLimit || 2000
                );
                setAmount(String(initialVal));
            }
        } catch (error) {
            console.error('Erro ao carregar opções do simulador:', error);
        } finally {
            setLoadingOptions(false);
        }
    };

    // Calculate real-time numbers
    const currentTermObj = simulatorConfig.terms.find((t) => Number(t.days) === Number(selectedTerm)) || {
        days: selectedTerm,
        interestRate: 15
    };
    const numAmount = parseFloat(amount) || 0;
    const rate = currentTermObj.interestRate || 15;
    const interestTotal = (numAmount * rate) / 100;
    const fixedFee = currentTermObj.fixedFee || 0;
    const totalToRepay = numAmount + interestTotal + fixedFee;

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + Number(selectedTerm));
    const formattedDueDate = dueDate.toLocaleDateString('pt-MZ', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });

    const isExceedingLimit = numAmount > simulatorConfig.clientLimit;

    const handleSubmitCredit = async () => {
        if (!client || !client._id) {
            showAlert('Erro', 'Cliente inválido para concessão.', 'error');
            return;
        }

        if (numAmount < simulatorConfig.minAmount) {
            showAlert('Valor Mínimo', `O valor mínimo permitido é de ${simulatorConfig.minAmount} MT.`, 'warning');
            return;
        }

        if (isExceedingLimit) {
            showAlert(
                'Limite Excedido',
                `O valor solicitado (${numAmount.toLocaleString()} MT) excede o limite autorizado do cliente (${simulatorConfig.clientLimit.toLocaleString()} MT).`,
                'warning'
            );
            return;
        }

        showAlert(
            'Confirmar Proposta',
            `Deseja submeter a solicitação de crédito de ${numAmount.toLocaleString()} MT a ${selectedTerm} dias para o cliente ${client.name}?`,
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Confirmar e Enviar',
                    onPress: async () => {
                        setSubmitting(true);
                        try {
                            const res = await api.post('/credits/request', {
                                clientId: client._id,
                                amount: numAmount,
                                term: selectedTerm,
                                purpose: purpose.trim() || 'Microcrédito',
                                periodicity: 'monthly'
                            });

                            if (res.data && res.data.success) {
                                showAlert(
                                    'Solicitação Enviada',
                                    'A proposta de crédito foi registada com sucesso e encaminhada para a aprovação institucional.',
                                    [
                                        {
                                            text: 'OK',
                                            onPress: () => navigation.goBack()
                                        }
                                    ],
                                    'success'
                                );
                            }
                        } catch (err) {
                            const errorMsg =
                                err.response?.data?.message || 'Falha ao submeter pedido de crédito.';
                            showAlert('Erro na Solicitação', errorMsg, 'error');
                        } finally {
                            setSubmitting(false);
                        }
                    }
                }
            ],
            'info'
        );
    };

    if (loadingOptions) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color="#0284c7" />
                    <Text style={{ marginTop: 12, color: '#64748b' }}>A carregar simulador financeiro...</Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.topNav}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                    <ArrowLeft size={20} color="#0f172a" />
                </TouchableOpacity>
                <Text style={styles.navTitle}>Conceder Crédito</Text>
                <View style={{ width: 40 }} />
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                {/* CLIENT SUMMARY CARD */}
                <View style={styles.clientCard}>
                    <View style={styles.avatar}>
                        <User size={22} color="#0284c7" />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.clientName}>{client?.name || 'Cliente Selecionado'}</Text>
                        <Text style={styles.clientPhone}>{client?.phone}</Text>
                        {client?.identityDocument ? (
                            <Text style={styles.clientDoc}>BI: {client.identityDocument}</Text>
                        ) : null}
                    </View>
                    <View style={styles.limitTag}>
                        <Text style={styles.limitTagLabel}>Limite Autorizado</Text>
                        <Text style={styles.limitTagValue}>
                            {Number(simulatorConfig.clientLimit).toLocaleString()} MT
                        </Text>
                    </View>
                </View>

                {/* AMOUNT INPUT BOX */}
                <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>Quanto pretende conceder?</Text>
                    <Text style={styles.sectionSubtitle}>
                        Mínimo: {simulatorConfig.minAmount.toLocaleString()} MT | Máximo:{' '}
                        {simulatorConfig.clientLimit.toLocaleString()} MT
                    </Text>

                    <View style={[styles.amountInputRow, isExceedingLimit && styles.amountInputRowError]}>
                        <Text style={styles.currencySymbol}>MT</Text>
                        <TextInput
                            style={styles.amountInput}
                            keyboardType="numeric"
                            value={amount}
                            onChangeText={setAmount}
                            placeholder="0"
                            placeholderTextColor="#94a3b8"
                        />
                    </View>

                    {isExceedingLimit && (
                        <View style={styles.errorAlert}>
                            <AlertCircle size={14} color="#b91c1c" style={{ marginRight: 6 }} />
                            <Text style={styles.errorAlertText}>
                                O montante ultrapassa o limite de {simulatorConfig.clientLimit.toLocaleString()} MT.
                            </Text>
                        </View>
                    )}

                    {/* QUICK SELECTION CHIPS */}
                    <View style={styles.quickChips}>
                        {[1000, 2000, 5000].map((val) => {
                            if (val > simulatorConfig.clientLimit && val !== simulatorConfig.clientLimit) return null;
                            return (
                                <TouchableOpacity
                                    key={val}
                                    style={[styles.chip, Number(amount) === val && styles.chipActive]}
                                    onPress={() => setAmount(String(val))}
                                >
                                    <Text style={[styles.chipText, Number(amount) === val && styles.chipTextActive]}>
                                        {val.toLocaleString()} MT
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                        <TouchableOpacity
                            style={[styles.chip, Number(amount) === simulatorConfig.clientLimit && styles.chipActive]}
                            onPress={() => setAmount(String(simulatorConfig.clientLimit))}
                        >
                            <Text
                                style={[
                                    styles.chipText,
                                    Number(amount) === simulatorConfig.clientLimit && styles.chipTextActive
                                ]}
                            >
                                Limite Máximo
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>

                {/* TERMS SELECTION */}
                <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>Seleccione o Prazo de Pagamento</Text>
                    <Text style={styles.sectionSubtitle}>
                        Prazos activos configurados pela instituição
                    </Text>

                    <View style={styles.termsGrid}>
                        {simulatorConfig.terms.map((t) => {
                            const isSelected = Number(selectedTerm) === Number(t.days);
                            return (
                                <TouchableOpacity
                                    key={t.days}
                                    style={[styles.termCard, isSelected && styles.termCardActive]}
                                    onPress={() => setSelectedTerm(t.days)}
                                    activeOpacity={0.8}
                                >
                                    <Clock size={18} color={isSelected ? '#0284c7' : '#64748b'} />
                                    <Text style={[styles.termTitle, isSelected && styles.termTitleActive]}>
                                        {t.label || `${t.days} Dias`}
                                    </Text>
                                    <Text style={[styles.termRate, isSelected && styles.termRateActive]}>
                                        Taxa: {t.interestRate}%
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>

                {/* PURPOSE */}
                <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>Finalidade do Crédito</Text>
                    <TextInput
                        style={styles.purposeInput}
                        value={purpose}
                        onChangeText={setPurpose}
                        placeholder="Ex: Capital de giro, mercadoria, emergência..."
                        placeholderTextColor="#94a3b8"
                    />
                </View>

                {/* SUMMARY BREAKDOWN */}
                <View style={styles.summaryCard}>
                    <View style={styles.summaryHeader}>
                        <TrendingUp size={18} color="#0284c7" />
                        <Text style={styles.summaryTitle}>Resumo da Simulação Financeira</Text>
                    </View>

                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>Valor Solicitado:</Text>
                        <Text style={styles.summaryValue}>{numAmount.toLocaleString()} MT</Text>
                    </View>

                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>Taxa de Juros ({rate}%):</Text>
                        <Text style={styles.summaryValue}>{interestTotal.toLocaleString()} MT</Text>
                    </View>

                    {fixedFee > 0 && (
                        <View style={styles.summaryRow}>
                            <Text style={styles.summaryLabel}>Encargos Administrativos:</Text>
                            <Text style={styles.summaryValue}>{fixedFee.toLocaleString()} MT</Text>
                        </View>
                    )}

                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>Data de Vencimento:</Text>
                        <Text style={[styles.summaryValue, { color: '#0284c7', fontWeight: '800' }]}>
                            {formattedDueDate}
                        </Text>
                    </View>

                    <View style={styles.summaryDivider} />

                    <View style={styles.totalRow}>
                        <Text style={styles.totalLabel}>Total a Reembolsar:</Text>
                        <Text style={styles.totalValue}>{totalToRepay.toLocaleString()} MT</Text>
                    </View>

                    <View style={styles.lateFeeNotice}>
                        <AlertCircle size={14} color="#92400e" style={{ marginRight: 6 }} />
                        <Text style={styles.lateFeeNoticeText}>
                            Penalização por atraso: {simulatorConfig.dailyLateFee} MT diários após a data de
                            vencimento ({formattedDueDate}).
                        </Text>
                    </View>
                </View>

                {/* SUBMIT BUTTON */}
                <TouchableOpacity
                    style={[styles.submitButton, (isExceedingLimit || submitting || numAmount <= 0) && styles.submitButtonDisabled]}
                    onPress={handleSubmitCredit}
                    disabled={isExceedingLimit || submitting || numAmount <= 0}
                    activeOpacity={0.8}
                >
                    {submitting ? (
                        <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                        <Text style={styles.submitButtonText}>Confirmar e Conceder Crédito</Text>
                    )}
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: '#f8fafc'
    },
    topNav: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9'
    },
    backButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#f1f5f9',
        justifyContent: 'center',
        alignItems: 'center'
    },
    navTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: '#0f172a'
    },
    scrollContent: {
        padding: 16,
        paddingBottom: 40
    },
    clientCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        padding: 16,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginBottom: 16,
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
        elevation: 2
    },
    avatar: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#e0f2fe',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12
    },
    clientName: {
        fontSize: 15,
        fontWeight: '700',
        color: '#0f172a'
    },
    clientPhone: {
        fontSize: 13,
        color: '#64748b',
        marginTop: 1
    },
    clientDoc: {
        fontSize: 11,
        color: '#94a3b8'
    },
    limitTag: {
        alignItems: 'flex-end',
        backgroundColor: '#f0fdf4',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#bbf7d0'
    },
    limitTagLabel: {
        fontSize: 10,
        color: '#15803d',
        fontWeight: '700',
        textTransform: 'uppercase'
    },
    limitTagValue: {
        fontSize: 14,
        fontWeight: '800',
        color: '#166534',
        marginTop: 2
    },
    sectionCard: {
        backgroundColor: '#ffffff',
        padding: 18,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginBottom: 16
    },
    sectionTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: '#0f172a'
    },
    sectionSubtitle: {
        fontSize: 12,
        color: '#64748b',
        marginTop: 2,
        marginBottom: 14
    },
    amountInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f8fafc',
        borderWidth: 2,
        borderColor: '#e2e8f0',
        borderRadius: 14,
        paddingHorizontal: 16,
        height: 60
    },
    amountInputRowError: {
        borderColor: '#ef4444',
        backgroundColor: '#fef2f2'
    },
    currencySymbol: {
        fontSize: 22,
        fontWeight: '800',
        color: '#0284c7',
        marginRight: 8
    },
    amountInput: {
        flex: 1,
        fontSize: 26,
        fontWeight: '800',
        color: '#0f172a'
    },
    errorAlert: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 8
    },
    errorAlertText: {
        color: '#b91c1c',
        fontSize: 12,
        fontWeight: '600'
    },
    quickChips: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 14
    },
    chip: {
        backgroundColor: '#f1f5f9',
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: 10
    },
    chipActive: {
        backgroundColor: '#0284c7'
    },
    chipText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#475569'
    },
    chipTextActive: {
        color: '#ffffff'
    },
    termsGrid: {
        flexDirection: 'row',
        gap: 10
    },
    termCard: {
        flex: 1,
        backgroundColor: '#f8fafc',
        borderWidth: 2,
        borderColor: '#e2e8f0',
        borderRadius: 14,
        paddingVertical: 14,
        alignItems: 'center',
        gap: 4
    },
    termCardActive: {
        borderColor: '#0284c7',
        backgroundColor: '#f0f9ff'
    },
    termTitle: {
        fontSize: 14,
        fontWeight: '800',
        color: '#475569'
    },
    termTitleActive: {
        color: '#0284c7'
    },
    termRate: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '600'
    },
    termRateActive: {
        color: '#0284c7'
    },
    purposeInput: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 12,
        padding: 12,
        fontSize: 14,
        color: '#0f172a'
    },
    summaryCard: {
        backgroundColor: '#ffffff',
        padding: 18,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#cbd5e1',
        marginBottom: 20
    },
    summaryHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 14
    },
    summaryTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#0f172a'
    },
    summaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 6
    },
    summaryLabel: {
        fontSize: 13,
        color: '#64748b'
    },
    summaryValue: {
        fontSize: 13,
        fontWeight: '700',
        color: '#1e293b'
    },
    summaryDivider: {
        height: 1,
        backgroundColor: '#f1f5f9',
        marginVertical: 10
    },
    totalRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 4
    },
    totalLabel: {
        fontSize: 15,
        fontWeight: '800',
        color: '#0f172a'
    },
    totalValue: {
        fontSize: 20,
        fontWeight: '900',
        color: '#059669'
    },
    lateFeeNotice: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#fffbeb',
        padding: 10,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#fef3c7',
        marginTop: 12
    },
    lateFeeNoticeText: {
        flex: 1,
        fontSize: 11,
        color: '#92400e',
        lineHeight: 16
    },
    submitButton: {
        backgroundColor: '#0284c7',
        height: 54,
        borderRadius: 14,
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#0284c7',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 12,
        elevation: 4
    },
    submitButtonDisabled: {
        backgroundColor: '#94a3b8',
        shadowOpacity: 0
    },
    submitButtonText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '800'
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center'
    }
});

