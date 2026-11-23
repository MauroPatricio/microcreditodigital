import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout';
import api from '../api';
import Modal from '../components/Modal';
import { 
    FiSettings, 
    FiSliders, 
    FiCalendar, 
    FiDollarSign, 
    FiPercent, 
    FiShield, 
    FiAlertCircle, 
    FiCheckCircle, 
    FiSave, 
    FiInfo,
    FiTrendingUp,
    FiLock
} from 'react-icons/fi';

const sanitizeNumericInput = (rawValue) => {
    if (rawValue === '' || rawValue === null || rawValue === undefined) return '';
    return String(rawValue).replace(/^0+(?=\d)/, '');
};

const toNumber = (val, fallback = 0) => {
    if (val === '' || val === null || val === undefined) return fallback;
    const parsed = Number(val);
    return Number.isNaN(parsed) ? fallback : parsed;
};

const CreditSimulatorSettings = () => {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [modal, setModal] = useState({ isOpen: false, title: '', message: '', type: 'success' });

    const [config, setConfig] = useState({
        minAmount: 500,
        initialAmount: 2000,
        maxAmount: 50000,
        stepAmount: 100,
        newClientLimit: 2000,
        recurringClientMaxLimit: 20000,
        terms: [
            { days: 15, label: '15 Dias', active: true, interestRate: 10, feeRate: 0, fixedFee: 0, description: 'Microcrédito de curto prazo (15 dias)' },
            { days: 21, label: '21 Dias', active: true, interestRate: 15, feeRate: 0, fixedFee: 0, description: 'Microcrédito de médio prazo (21 dias)' },
            { days: 30, label: '30 Dias', active: true, interestRate: 20, feeRate: 0, fixedFee: 0, description: 'Microcrédito regular (30 dias)' }
        ],
        calculationMethod: 'flat',
        taxRate: 0,
        lateFeeDailyRate: 1,
        lateFeeFixed: 50,
        gracePeriodDays: 0,
        progressiveLimit: {
            minPaidCreditsForLevel2: 3,
            minDaysObservationLevel2: 60,
            level2IncreasePercentage: 15,
            minPaidCreditsForLevel3: 6,
            level3IncreasePercentage: 25,
            maxDebtToIncomeRatio: 40,
            autoApproveIncrease: false
        }
    });

    useEffect(() => {
        fetchConfig();
    }, []);

    const fetchConfig = async () => {
        try {
            setLoading(true);
            const res = await api.get('/institutions/simulator-config');
            if (res.data?.success && res.data.data) {
                setConfig(res.data.data);
            }
        } catch (error) {
            console.error('Erro ao carregar configurações do simulador:', error);
            setModal({
                isOpen: true,
                title: 'Erro de Carregamento',
                message: error.response?.data?.message || 'Não foi possível carregar as configurações do simulador.',
                type: 'error'
            });
        } finally {
            setLoading(false);
        }
    };

    const handleBasicChange = (field, value) => {
        setConfig(prev => ({
            ...prev,
            [field]: value
        }));
    };

    const handleTermChange = (index, field, value) => {
        setConfig(prev => {
            const newTerms = [...prev.terms];
            newTerms[index] = {
                ...newTerms[index],
                [field]: value
            };
            return { ...prev, terms: newTerms };
        });
    };

    const handleProgressiveChange = (field, value) => {
        setConfig(prev => ({
            ...prev,
            progressiveLimit: {
                ...prev.progressiveLimit,
                [field]: value
            }
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        // Validação: pelo menos um prazo deve estar ativo
        const hasActiveTerm = config.terms?.some(t => t.active);
        if (!hasActiveTerm) {
            setModal({
                isOpen: true,
                title: 'Atenção',
                message: 'Pelo menos um dos prazos (15, 21 ou 30 dias) deve permanecer ativo.',
                type: 'warning'
            });
            return;
        }

        setSaving(true);
        try {
            const payload = {
                ...config,
                minAmount: toNumber(config.minAmount, 0),
                initialAmount: toNumber(config.initialAmount, 0),
                maxAmount: toNumber(config.maxAmount, 0),
                stepAmount: toNumber(config.stepAmount, 100),
                newClientLimit: toNumber(config.newClientLimit, 0),
                recurringClientMaxLimit: toNumber(config.recurringClientMaxLimit, 0),
                taxRate: toNumber(config.taxRate, 0),
                lateFeeDailyRate: toNumber(config.lateFeeDailyRate, 0),
                lateFeeFixed: toNumber(config.lateFeeFixed, 0),
                gracePeriodDays: toNumber(config.gracePeriodDays, 0),
                terms: (config.terms || []).map((t) => ({
                    ...t,
                    interestRate: toNumber(t.interestRate, 0),
                    feeRate: toNumber(t.feeRate, 0),
                    fixedFee: toNumber(t.fixedFee, 0)
                })),
                progressiveLimit: {
                    ...(config.progressiveLimit || {}),
                    minPaidCreditsForLevel2: toNumber(config.progressiveLimit?.minPaidCreditsForLevel2, 3),
                    minDaysObservationLevel2: toNumber(config.progressiveLimit?.minDaysObservationLevel2, 60),
                    level2IncreasePercentage: toNumber(config.progressiveLimit?.level2IncreasePercentage, 15),
                    minPaidCreditsForLevel3: toNumber(config.progressiveLimit?.minPaidCreditsForLevel3, 6),
                    level3IncreasePercentage: toNumber(config.progressiveLimit?.level3IncreasePercentage, 25),
                    maxDebtToIncomeRatio: toNumber(config.progressiveLimit?.maxDebtToIncomeRatio, 40)
                }
            };
            const res = await api.put('/institutions/simulator-config', payload);
            if (res.data?.success) {
                setModal({
                    isOpen: true,
                    title: 'Configurações Gravadas',
                    message: 'As definições do simulador de crédito e limites progressivos foram atualizadas com sucesso.',
                    type: 'success'
                });
                setConfig(res.data.data);
            }
        } catch (error) {
            console.error('Erro ao salvar simulador:', error);
            setModal({
                isOpen: true,
                title: 'Erro ao Gravar',
                message: error.response?.data?.message || 'Falha ao gravar configurações do simulador.',
                type: 'error'
            });
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <Layout>
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    A carregar configurações do simulador TaquiMola...
                </div>
            </Layout>
        );
    }

    return (
        <Layout>
            <div style={{ marginBottom: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                    <div style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '12px',
                        backgroundColor: '#eff6ff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#2563eb'
                    }}>
                        <FiSliders size={22} />
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0 }}>Simulador de Crédito</h1>
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                            Configurações → Produtos de Crédito → Simulador de Crédito
                        </span>
                    </div>
                </div>
                <p style={{ color: 'var(--text-muted)', maxWidth: '800px', lineHeight: 1.5, marginTop: '0.5rem' }}>
                    Controle centralmente as taxas, prazos obrigatórios (15, 21 e 30 dias), limites de entrada para novos clientes e o motor de aumento progressivo do limite. Todas as alterações são sincronizadas imediatamente com a aplicação Mobile.
                </p>
            </div>

            <form onSubmit={handleSubmit}>
                {/* 1. VALORES E LIMITES DO CRÉDITO */}
                <div className="card" style={{ marginBottom: '2rem', borderRadius: '16px', padding: '1.75rem' }}>
                    <h2 style={{ fontSize: '1.2rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
                        <FiDollarSign color="#2563eb" /> A. Valores e Limites de Crédito
                    </h2>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Valor Mínimo Permitido (MT) *
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="100"
                                step="100"
                                value={config.minAmount ?? ''}
                                onChange={(e) => handleBasicChange('minAmount', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Menor montante que pode ser simulado</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Valor Inicial / Limite de Entrada (MT) *
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="100"
                                step="100"
                                value={config.initialAmount ?? ''}
                                onChange={(e) => handleBasicChange('initialAmount', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Valor sugerido por padrão ao abrir o simulador</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Incremento de Valores / Passo (MT) *
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="10"
                                step="10"
                                value={config.stepAmount ?? ''}
                                onChange={(e) => handleBasicChange('stepAmount', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Intervalo do slider (ex: de 100 em 100 MT)</small>
                        </div>

                        <div style={{ backgroundColor: '#f0fdf4', padding: '1rem', borderRadius: '12px', border: '1px solid #bbf7d0' }}>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 800, color: '#166534', marginBottom: '0.4rem' }}>
                                Limite Máximo — Novo Cliente (Nível 1) *
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="100"
                                step="100"
                                value={config.newClientLimit ?? ''}
                                onChange={(e) => handleBasicChange('newClientLimit', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: '#15803d', fontSize: '0.75rem' }}>Teto máximo atribuído a quem ainda não possui histórico</small>
                        </div>

                        <div style={{ backgroundColor: '#eff6ff', padding: '1rem', borderRadius: '12px', border: '1px solid #bfdbfe' }}>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 800, color: '#1e40af', marginBottom: '0.4rem' }}>
                                Limite Máximo — Clientes Recorrentes *
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="100"
                                step="500"
                                value={config.recurringClientMaxLimit ?? ''}
                                onChange={(e) => handleBasicChange('recurringClientMaxLimit', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: '#2563eb', fontSize: '0.75rem' }}>Limite progressivo máximo para clientes com histórico</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Limite Máximo Global da Instituição (MT) *
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="100"
                                step="1000"
                                value={config.maxAmount ?? ''}
                                onChange={(e) => handleBasicChange('maxAmount', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Teto absoluto da carteira de microcrédito</small>
                        </div>
                    </div>
                </div>

                {/* 2. PRAZOS DISPONÍVEIS (15, 21 e 30 DIAS) */}
                <div className="card" style={{ marginBottom: '2rem', borderRadius: '16px', padding: '1.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <h2 style={{ fontSize: '1.2rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                            <FiCalendar color="#2563eb" /> B. Prazos de Simulação Disponíveis
                        </h2>
                        <span style={{ fontSize: '0.8rem', backgroundColor: '#eff6ff', color: '#1d4ed8', padding: '4px 10px', borderRadius: '8px', fontWeight: 700 }}>
                            Prazos Padrão: 15, 21 e 30 Dias
                        </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.25rem' }}>
                        {config.terms.map((term, index) => (
                            <div 
                                key={term.days}
                                style={{
                                    border: term.active ? '2px solid #2563eb' : '1px solid var(--border-color, #e2e8f0)',
                                    borderRadius: '14px',
                                    padding: '1.25rem',
                                    backgroundColor: term.active ? 'var(--card-bg, #ffffff)' : '#f8fafc',
                                    transition: 'all 0.2s ease'
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                        <div style={{
                                            width: '36px',
                                            height: '36px',
                                            borderRadius: '10px',
                                            backgroundColor: term.active ? '#dbeafe' : '#e2e8f0',
                                            color: term.active ? '#1d4ed8' : '#64748b',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            fontWeight: 800,
                                            fontSize: '0.9rem'
                                        }}>
                                            {term.days}d
                                        </div>
                                        <div>
                                            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>{term.label || `${term.days} Dias`}</h3>
                                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                {term.active ? 'Ativo no Mobile' : 'Desativado'}
                                            </span>
                                        </div>
                                    </div>

                                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={term.active}
                                            onChange={(e) => handleTermChange(index, 'active', e.target.checked)}
                                            style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                        />
                                        <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>Ativar</span>
                                    </label>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.3rem' }}>
                                            Taxa de Juros (%) *
                                        </label>
                                        <div style={{ position: 'relative' }}>
                                            <input
                                                type="number"
                                                className="form-control"
                                                min="0"
                                                step="0.5"
                                                value={term.interestRate ?? ''}
                                                onChange={(e) => handleTermChange(index, 'interestRate', sanitizeNumericInput(e.target.value))}
                                                disabled={!term.active}
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.3rem' }}>
                                            Comissão (%)
                                        </label>
                                        <input
                                            type="number"
                                            className="form-control"
                                            min="0"
                                            step="0.5"
                                            value={term.feeRate ?? ''}
                                            onChange={(e) => handleTermChange(index, 'feeRate', sanitizeNumericInput(e.target.value))}
                                            disabled={!term.active}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.3rem' }}>
                                        Encargo Fixo de Processamento (MT)
                                    </label>
                                    <input
                                        type="number"
                                        className="form-control"
                                        min="0"
                                        step="10"
                                        value={term.fixedFee ?? ''}
                                        onChange={(e) => handleTermChange(index, 'fixedFee', sanitizeNumericInput(e.target.value))}
                                        disabled={!term.active}
                                    />
                                    <small style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                                        Taxa administrativa fixa somada ao montante
                                    </small>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* 3. CONFIGURAÇÃO FINANCEIRA E REGRAS DE ATRASO */}
                <div className="card" style={{ marginBottom: '2rem', borderRadius: '16px', padding: '1.75rem' }}>
                    <h2 style={{ fontSize: '1.2rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
                        <FiPercent color="#2563eb" /> C. Configuração Financeira & Regras de Atraso
                    </h2>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Método de Amortização
                            </label>
                            <select
                                className="form-control"
                                value={config.calculationMethod}
                                onChange={(e) => handleBasicChange('calculationMethod', e.target.value)}
                            >
                                <option value="flat">Juros Simples / Flat (Recomendado)</option>
                                <option value="declining_balance">Saldo Devedor / Amortização Decrescente</option>
                            </select>
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Fórmula aplicada aos juros do microcrédito</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Imposto Aplicável (%) (ex: IVA/ISPC)
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="0"
                                step="0.5"
                                value={config.taxRate ?? ''}
                                onChange={(e) => handleBasicChange('taxRate', sanitizeNumericInput(e.target.value))}
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Percentagem de imposto cobrado sobre juros/encargos</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Multa Diária por Atraso (%)
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="0"
                                step="0.1"
                                value={config.lateFeeDailyRate ?? ''}
                                onChange={(e) => handleBasicChange('lateFeeDailyRate', sanitizeNumericInput(e.target.value))}
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Taxa de juro de mora ao dia após a data de vencimento</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Taxa Fixa de Incumprimento (MT)
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="0"
                                step="10"
                                value={config.lateFeeFixed ?? ''}
                                onChange={(e) => handleBasicChange('lateFeeFixed', sanitizeNumericInput(e.target.value))}
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Cobrada no primeiro dia útil após atraso</small>
                        </div>
                    </div>
                </div>

                {/* 4. MOTOR DE AUMENTO PROGRESSIVO DO LIMITE */}
                <div className="card" style={{ marginBottom: '2rem', borderRadius: '16px', padding: '1.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <h2 style={{ fontSize: '1.2rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                            <FiTrendingUp color="#059669" /> D. Motor de Aumento Progressivo do Limite
                        </h2>
                        <span style={{ fontSize: '0.8rem', backgroundColor: '#d1fae5', color: '#065f46', padding: '4px 10px', borderRadius: '8px', fontWeight: 700 }}>
                            Classificação de Níveis 1, 2 e 3
                        </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Mínimo de Créditos Liquidados (Nível 2)
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="1"
                                value={config.progressiveLimit?.minPaidCreditsForLevel2 ?? ''}
                                onChange={(e) => handleProgressiveChange('minPaidCreditsForLevel2', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Operações 100% liquidadas sem atrasos (Padrão: 3)</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Período Mínimo de Observação (Dias)
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="1"
                                value={config.progressiveLimit?.minDaysObservationLevel2 ?? ''}
                                onChange={(e) => handleProgressiveChange('minDaysObservationLevel2', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Tempo de relacionamento histórico (Padrão: 60 dias)</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Percentagem de Aumento (Nível 2) (%)
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="5"
                                max="50"
                                value={config.progressiveLimit?.level2IncreasePercentage ?? ''}
                                onChange={(e) => handleProgressiveChange('level2IncreasePercentage', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Percentual de subida sobre o limite anterior (10% a 15%)</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Mínimo de Créditos Liquidados (Nível 3)
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="3"
                                value={config.progressiveLimit?.minPaidCreditsForLevel3 ?? ''}
                                onChange={(e) => handleProgressiveChange('minPaidCreditsForLevel3', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Operações para atingir o Nível 3 — Cliente Recorrente</small>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                                Taxa Máxima de Esforço sobre Rendimento (%)
                            </label>
                            <input
                                type="number"
                                className="form-control"
                                min="10"
                                max="100"
                                value={config.progressiveLimit?.maxDebtToIncomeRatio ?? ''}
                                onChange={(e) => handleProgressiveChange('maxDebtToIncomeRatio', sanitizeNumericInput(e.target.value))}
                                required
                            />
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Compromisso máximo da renda declarada (Padrão: 40%)</small>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem' }}>
                                <input
                                    type="checkbox"
                                    checked={config.progressiveLimit?.autoApproveIncrease}
                                    onChange={(e) => handleProgressiveChange('autoApproveIncrease', e.target.checked)}
                                    style={{ width: '20px', height: '20px', cursor: 'pointer' }}
                                />
                                Aprovação Automática de Aumento de Limite
                            </label>
                            <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '4px' }}>
                                Se desmarcado, cada aumento gera uma proposta no <strong>Painel de Risco</strong> para validação de um operador.
                            </small>
                        </div>
                    </div>
                </div>

                {/* BOTÃO SALVAR */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1.5rem', marginBottom: '3rem' }}>
                    <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={saving}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            padding: '0.85rem 2rem',
                            fontSize: '1rem',
                            fontWeight: 800,
                            borderRadius: '12px'
                        }}
                    >
                        <FiSave size={18} />
                        {saving ? 'A gravar configurações...' : 'Salvar Configurações do Simulador'}
                    </button>
                </div>
            </form>

            <Modal
                isOpen={modal.isOpen}
                title={modal.title}
                message={modal.message}
                type={modal.type}
                onClose={() => setModal({ ...modal, isOpen: false })}
            />
        </Layout>
    );
};

export default CreditSimulatorSettings;
