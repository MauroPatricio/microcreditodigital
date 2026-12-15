import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import Modal from '../components/Modal';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { computeEndMonthFromStart, computeFixationPeriod } from '../utils/esistafeFormat';
import {
    FiShield, FiCheckCircle, FiClock, FiXCircle, FiRefreshCw,
    FiDownload, FiPlus, FiEdit2, FiTrash2, FiSettings, FiDollarSign,
    FiLock, FiAlertTriangle, FiUploadCloud, FiActivity, FiArrowRight
} from 'react-icons/fi';

const OPERATING_LABELS = {
    C: 'Fixação (C)',
    U: 'Alteração (U)',
    D: 'Cancelamento (D)'
};

const getStatusBadge = (row) => {
    if (row.operatingType === 'D' || row.fixationStatus === 'CANCELADO') {
        return { label: 'Cancelado (e-SISTAFE)', bg: '#e2e8f0', color: '#334155' };
    }
    if (!row.fixationStatus || row.fixationStatus === 'PENDENTE') {
        return { label: 'Pendente API Gateway', bg: '#fef3c7', color: '#92400e' };
    }
    if (row.fixationStatus === '100') {
        return { label: 'Desconto Fixado (100)', bg: '#d1fae5', color: '#065f46' };
    }
    return { label: `Erro (${row.fixationStatus})`, bg: '#fee2e2', color: '#991b1b' };
};

const EsistafeRetention = () => {
    const { user, hasFeature } = useAuth();
    const navigate = useNavigate();
    const canManageConfig = ['owner', 'admin', 'super_admin'].includes(user?.role);
    const hasAccess = user?.role === 'super_admin' || hasFeature('esistafe_retention');

    const [activeTab, setActiveTab] = useState('fixations'); // 'fixations' | 'accomplished' | 'config'
    const [loading, setLoading] = useState(true);
    const [fixations, setFixations] = useState([]);
    const [stats, setStats] = useState({ total: 0, pending: 0, fixed: 0, failed: 0, cancelled: 0, monthlyRetainedVolume: 0 });
    const [eligibleCredits, setEligibleCredits] = useState([]);
    const [accomplishedList, setAccomplishedList] = useState([]);
    const [statusFilter, setStatusFilter] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [syncing, setSyncing] = useState(false);

    const [configForm, setConfigForm] = useState({
        enabled: false,
        mode: 'sandbox',
        deductionCode: '527',
        referencePrefix: 'MCR',
        transactionCode: '001',
        authUrl: '',
        requestUrl: '',
        responseUrl: '',
        authKey: '',
        hasAuthKey: false,
        timeoutMs: 30000
    });
    const [savingConfig, setSavingConfig] = useState(false);
    const [testingConn, setTestingConn] = useState(false);

    // Modals
    const [createModal, setCreateModal] = useState(false);
    const [createMode, setCreateMode] = useState('nuit'); // 'nuit' | 'token'
    const defaultPeriod = computeFixationPeriod(6);
    const [createForm, setCreateForm] = useState({
        creditId: '',
        employeeNuit: '',
        employeeName: '',
        employeeToken: '',
        organicCode: '',
        organicDescription: '',
        discountValue: '',
        installments: '6',
        startDate: defaultPeriod.startMonthInput,
        endDate: defaultPeriod.endMonthInput,
        remarks: 'Criação do pedido de fixação'
    });
    const [submittingFixation, setSubmittingFixation] = useState(false);

    const [editModal, setEditModal] = useState({ open: false, row: null, discountValue: '', startDate: '', endDate: '', remarks: '' });
    const [detailModal, setDetailModal] = useState({ open: false, row: null });
    const [feedbackModal, setFeedbackModal] = useState({ isOpen: false, title: '', message: '', type: 'success' });

    // Reconciliation form
    const [reconcileForm, setReconcileForm] = useState({
        bankReference: '',
        employeeNuit: '',
        amount: '',
        referenceMonth: new Date().getMonth() + 1,
        referenceYear: new Date().getFullYear()
    });
    const [batchCsvText, setBatchCsvText] = useState('');
    const [reconciling, setReconciling] = useState(false);

    const showFeedback = (title, message, type = 'success') => {
        setFeedbackModal({ isOpen: true, title, message, type });
    };

    const loadAllData = useCallback(async () => {
        if (!hasAccess) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const [fixRes, credRes, accRes, cfgRes] = await Promise.allSettled([
                api.get('/esistafe/fixations', { params: { status: statusFilter || undefined, search: searchQuery || undefined } }),
                api.get('/esistafe/eligible-credits'),
                api.get('/esistafe/accomplished'),
                api.get('/esistafe/config')
            ]);

            if (fixRes.status === 'fulfilled' && fixRes.value.data?.success) {
                setFixations(fixRes.value.data.data.fixations || []);
                setStats(fixRes.value.data.data.stats || {});
            }
            if (credRes.status === 'fulfilled' && credRes.value.data?.success) {
                setEligibleCredits(credRes.value.data.data || []);
            }
            if (accRes.status === 'fulfilled' && accRes.value.data?.success) {
                setAccomplishedList(accRes.value.data.data || []);
            }
            if (cfgRes.status === 'fulfilled' && cfgRes.value.data?.success && cfgRes.value.data.data) {
                setConfigForm((prev) => ({
                    ...prev,
                    ...cfgRes.value.data.data,
                    authKey: ''
                }));
            }
        } catch (err) {
            console.error('Erro ao carregar módulo e-SISTAFE:', err);
        } finally {
            setLoading(false);
        }
    }, [hasAccess, statusFilter, searchQuery]);

    useEffect(() => {
        loadAllData();
    }, [loadAllData]);

    const handleSelectCredit = (creditId) => {
        const selected = eligibleCredits.find((c) => c._id === creditId);
        if (!selected) {
            setCreateForm((prev) => ({ ...prev, creditId: '' }));
            return;
        }
        const months = Math.max(1, parseInt(selected.term, 10) || 1);
        const period = computeFixationPeriod(months);
        setCreateForm((prev) => ({
            ...prev,
            creditId,
            employeeNuit: selected.client?.publicEmployee?.nuit || selected.client?.nuit || '',
            employeeName: selected.client?.name || '',
            organicCode: selected.client?.publicEmployee?.organicCode || prev.organicCode,
            organicDescription: selected.client?.publicEmployee?.organicDescription || prev.organicDescription,
            discountValue: String(selected.installmentAmount || Math.round((selected.amount || 0) / months)),
            installments: String(months),
            startDate: period.startMonthInput,
            endDate: period.endMonthInput
        }));
    };

    const handleSubmitFixation = async (e) => {
        e.preventDefault();
        setSubmittingFixation(true);
        try {
            const buildInput = {
                creditId: createForm.creditId || undefined,
                organicCode: createForm.organicCode,
                discountValue: Number(createForm.discountValue),
                installments: Number(createForm.installments) || 1,
                startDate: createForm.startDate,
                endDate: createForm.endDate,
                operatingType: 'C'
            };
            if (createMode === 'token') {
                buildInput.employeeToken = createForm.employeeToken;
            } else {
                buildInput.employeeNuit = createForm.employeeNuit;
            }

            const buildRes = await api.post('/esistafe/fixations/build-payload', buildInput);
            const gatewayPayload = buildRes.data?.data;

            const res = await api.post('/esistafe/fixations', {
                ...gatewayPayload,
                creditId: createForm.creditId || undefined,
                employeeName: createForm.employeeName,
                organicDescription: createForm.organicDescription,
                remarks: createForm.remarks
            });
            if (res.data?.success) {
                setCreateModal(false);
                showFeedback('Fixação Submetida', res.data.message);
                loadAllData();
            }
        } catch (err) {
            showFeedback('Erro na Submissão', err.response?.data?.message || 'Não foi possível submeter o pedido.', 'error');
        } finally {
            setSubmittingFixation(false);
        }
    };

    const handleSyncGateway = async () => {
        setSyncing(true);
        try {
            const res = await api.post('/esistafe/fixations/sync');
            showFeedback('Sincronização Concluída', res.data?.message || 'Estado actualizado.');
            loadAllData();
        } catch (err) {
            showFeedback('Erro na Sincronização', err.response?.data?.message || 'Falha ao consultar API Gateway.', 'error');
        } finally {
            setSyncing(false);
        }
    };

    const handleReprocess = async (row) => {
        try {
            const res = await api.post(`/esistafe/fixations/${row._id}/reprocess`);
            showFeedback('Reprocessado', res.data?.message || 'Pedido reenviado ao e-SISTAFE.');
            loadAllData();
        } catch (err) {
            showFeedback('Erro', err.response?.data?.message || 'Falha ao reprocessar.', 'error');
        }
    };

    const handleCancelFixation = async (row) => {
        if (!window.confirm(`Confirma submeter o cancelamento (D) da referência ${row.bankReference}?`)) return;
        try {
            const res = await api.post(`/esistafe/fixations/${row._id}/cancel`, {
                remarks: 'Cancelamento solicitado pelo operador'
            });
            showFeedback('Cancelamento Submetido', res.data?.message || 'Cancelamento registado.');
            loadAllData();
        } catch (err) {
            showFeedback('Erro', err.response?.data?.message || 'Falha ao cancelar fixação.', 'error');
        }
    };

    const handleUpdateFixation = async (e) => {
        e.preventDefault();
        if (!editModal.row) return;
        try {
            const res = await api.put(`/esistafe/fixations/${editModal.row._id}`, {
                discountValue: Number(editModal.discountValue),
                startDate: editModal.startDate,
                endDate: editModal.endDate,
                remarks: editModal.remarks
            });
            setEditModal({ open: false, row: null, discountValue: '', startDate: '', endDate: '', remarks: '' });
            showFeedback('Alteração (U) Submetida', res.data?.message || 'Alteração enviada.');
            loadAllData();
        } catch (err) {
            showFeedback('Erro', err.response?.data?.message || 'Falha ao submeter alteração.', 'error');
        }
    };

    const handleExportCsv = async () => {
        try {
            const res = await api.get('/esistafe/fixations/export-csv', { responseType: 'blob' });
            const url = URL.createObjectURL(res.data);
            const link = document.createElement('a');
            link.href = url;
            const dStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            link.setAttribute('download', `PEDIDORT${configForm.deductionCode || '527'}${dStr}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        } catch (err) {
            showFeedback('Erro na Exportação', err.response?.data?.message || 'Não foi possível exportar o CSV.', 'error');
        }
    };

    const handleSingleReconcile = async (e) => {
        e.preventDefault();
        setReconciling(true);
        try {
            const res = await api.post('/esistafe/accomplished/reconcile', {
                items: [{
                    bankReference: reconcileForm.bankReference,
                    employeeNuit: reconcileForm.employeeNuit,
                    amount: Number(reconcileForm.amount),
                    referenceMonth: Number(reconcileForm.referenceMonth),
                    referenceYear: Number(reconcileForm.referenceYear)
                }]
            });
            showFeedback('Reconciliação Concluída', res.data?.message);
            setReconcileForm((prev) => ({ ...prev, bankReference: '', employeeNuit: '', amount: '' }));
            loadAllData();
        } catch (err) {
            showFeedback('Erro na Reconciliação', err.response?.data?.message || 'Falha ao reconciliar desconto.', 'error');
        } finally {
            setReconciling(false);
        }
    };

    const handleBatchReconcile = async () => {
        const lines = batchCsvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const items = lines.map((line) => {
            const parts = line.split(/[;,]/).map((p) => p.trim().replace(/^"|"$/g, ''));
            return {
                employeeNuit: parts[0] || '',
                bankReference: parts[1] || '',
                amount: Number(parts[2] || 0),
                referenceMonth: Number(parts[3] || reconcileForm.referenceMonth),
                referenceYear: Number(parts[4] || reconcileForm.referenceYear)
            };
        }).filter((it) => it.bankReference && it.amount > 0);

        if (items.length === 0) {
            showFeedback('Formato Inválido', 'Insira linhas no formato: NUIT; REFERENCIA; VALOR', 'error');
            return;
        }
        setReconciling(true);
        try {
            const res = await api.post('/esistafe/accomplished/reconcile', { items });
            showFeedback('Lote Reconciliado', res.data?.message);
            setBatchCsvText('');
            loadAllData();
        } catch (err) {
            showFeedback('Erro no Lote', err.response?.data?.message || 'Falha na reconciliação em lote.', 'error');
        } finally {
            setReconciling(false);
        }
    };

    const handleSaveConfig = async (e) => {
        e.preventDefault();
        setSavingConfig(true);
        try {
            const payload = { ...configForm };
            delete payload.hasAuthKey;
            const res = await api.put('/esistafe/config', payload);
            if (res.data?.success) {
                setConfigForm((prev) => ({ ...prev, ...res.data.data, authKey: '' }));
                showFeedback('Configuração Guardada', res.data.message);
            }
        } catch (err) {
            showFeedback('Erro', err.response?.data?.message || 'Erro ao guardar configuração.', 'error');
        } finally {
            setSavingConfig(false);
        }
    };

    const handleTestConnection = async () => {
        setTestingConn(true);
        try {
            const res = await api.post('/esistafe/config/test', {
                mode: configForm.mode,
                authUrl: configForm.authUrl,
                ...(configForm.authKey ? { authKey: configForm.authKey } : {})
            });
            showFeedback('Ligação Validada', res.data?.data?.message || 'API Gateway operacional.');
        } catch (err) {
            showFeedback('Falha no Teste', err.response?.data?.message || 'Não foi possível autenticar na API Gateway.', 'error');
        } finally {
            setTestingConn(false);
        }
    };

    if (!hasAccess) {
        return (
            <Layout>
                <div className="card" style={{ maxWidth: '760px', margin: '2rem auto', padding: '2.5rem', textAlign: 'center' }}>
                    <div style={{
                        width: '68px', height: '68px', borderRadius: '20px', margin: '0 auto 1.25rem',
                        background: 'rgba(245, 158, 11, 0.14)', color: '#f59e0b',
                        display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}>
                        <FiLock size={32} />
                    </div>
                    <span style={{
                        display: 'inline-block', padding: '0.25rem 0.75rem', borderRadius: '9999px',
                        background: 'rgba(245, 158, 11, 0.14)', color: '#fbbf24', fontSize: '0.75rem', fontWeight: 700,
                        marginBottom: '0.75rem'
                    }}>
                        FUNCIONALIDADE EXCLUSIVA DO PACOTE PREMIUM
                    </span>
                    <h1 style={{ fontSize: '1.65rem', fontWeight: 800, marginBottom: '0.75rem' }}>
                        Retenção na Fonte — API Gateway e-SISTAFE
                    </h1>
                    <p style={{ color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: '1.75rem' }}>
                        Automatize a fixação, alteração, cancelamento, consulta de estado (`businessCodes`) e reconciliação de descontos salariais de funcionários públicos directamente com a API Gateway do CEDSIF / e-SISTAFE (rubrica de dedução + exportação oficial `PEDIDORT`).
                    </p>
                    <button
                        type="button"
                        className="btn-primary"
                        onClick={() => navigate('/my-subscription')}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.85rem 1.75rem' }}
                    >
                        <span>Fazer Upgrade para Premium</span>
                        <FiArrowRight />
                    </button>
                </div>
            </Layout>
        );
    }

    return (
        <Layout>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: 0 }}>
                            Retenção na Fonte (e-SISTAFE)
                        </h1>
                        <span style={{
                            padding: '0.25rem 0.7rem', borderRadius: '9999px', fontSize: '0.72rem', fontWeight: 700,
                            background: configForm.mode === 'production' ? '#d1fae5' : '#e0f2fe',
                            color: configForm.mode === 'production' ? '#065f46' : '#075985'
                        }}>
                            {configForm.mode === 'production' ? 'PRODUÇÃO CEDSIF' : 'MODO SANDBOX'}
                        </span>
                    </div>
                    <p style={{ color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                        Fixação de descontos na fonte, sincronização API Gateway e reconciliação mensal de folha.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <button type="button" className="btn-secondary" onClick={handleSyncGateway} disabled={syncing} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                        <FiRefreshCw className={syncing ? 'spin' : ''} />
                        <span>{syncing ? 'A sincronizar...' : 'Sincronizar API Gateway'}</span>
                    </button>
                    <button type="button" className="btn-secondary" onClick={handleExportCsv} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                        <FiDownload />
                        <span>Exportar CSV Oficial</span>
                    </button>
                    <button type="button" className="btn-primary" onClick={() => setCreateModal(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                        <FiPlus />
                        <span>Nova Fixação (C)</span>
                    </button>
                </div>
            </div>

            {/* KPI Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                <div className="card" style={{ padding: '1.15rem' }}>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>FIXAÇÕES ACTIVAS (100)</p>
                    <h2 style={{ fontSize: '1.65rem', fontWeight: 800, color: '#10b981', margin: '0.35rem 0 0' }}>{stats.fixed || 0}</h2>
                </div>
                <div className="card" style={{ padding: '1.15rem' }}>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>PENDENTES API GATEWAY</p>
                    <h2 style={{ fontSize: '1.65rem', fontWeight: 800, color: '#f59e0b', margin: '0.35rem 0 0' }}>{stats.pending || 0}</h2>
                </div>
                <div className="card" style={{ padding: '1.15rem' }}>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>COM ERRO / REPROCESSO</p>
                    <h2 style={{ fontSize: '1.65rem', fontWeight: 800, color: '#ef4444', margin: '0.35rem 0 0' }}>{stats.failed || 0}</h2>
                </div>
                <div className="card" style={{ padding: '1.15rem' }}>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>VOLUME MENSAL RETIDO</p>
                    <h2 style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--accent)', margin: '0.35rem 0 0' }}>
                        {Number(stats.monthlyRetainedVolume || 0).toLocaleString('pt-MZ')} MT
                    </h2>
                </div>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setActiveTab('fixations')} className={activeTab === 'fixations' ? 'btn-primary' : 'btn-secondary'}>
                    Fixações (C / U / D)
                </button>
                <button type="button" onClick={() => setActiveTab('accomplished')} className={activeTab === 'accomplished' ? 'btn-primary' : 'btn-secondary'}>
                    Realizados & Reconciliação
                </button>
                {canManageConfig && (
                    <button type="button" onClick={() => setActiveTab('config')} className={activeTab === 'config' ? 'btn-primary' : 'btn-secondary'}>
                        <FiSettings style={{ marginRight: '0.35rem' }} /> Configuração API Gateway
                    </button>
                )}
            </div>

            {/* TAB 1: FIXAÇÕES */}
            {activeTab === 'fixations' && (
                <div className="card" style={{ padding: 0 }}>
                    <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid var(--border-light)', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <input
                            type="text"
                            placeholder="Pesquisar NUIT, nome, referência bancária ou businessCode..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ flex: 1, minWidth: '220px', padding: '0.6rem 0.9rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                        />
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            style={{ padding: '0.6rem 0.9rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                        >
                            <option value="">Todos os Estados</option>
                            <option value="pending">Pendente API Gateway</option>
                            <option value="fixed">Fixado com Sucesso (100)</option>
                            <option value="error">Com Erro</option>
                        </select>
                    </div>

                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-main)' }}>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>REFERÊNCIA / BUSINESS CODE</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>FUNCIONÁRIO (NUIT)</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>PERÍODO / RUBRICA</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>VALOR MENSAL</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>OPERAÇÃO</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>ESTADO e-SISTAFE</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'right' }}>ACÇÕES</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr><td colSpan="7" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>A carregar registos...</td></tr>
                                ) : fixations.length === 0 ? (
                                    <tr><td colSpan="7" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>Nenhuma fixação submetida até ao momento.</td></tr>
                                ) : fixations.map((row) => {
                                    const badge = getStatusBadge(row);
                                    return (
                                        <tr key={row._id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                                            <td style={{ padding: '0.9rem 1rem' }}>
                                                <div style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '0.85rem' }}>{row.bankReference}</div>
                                                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>BC: {row.businessCode || '---'}</div>
                                            </td>
                                            <td style={{ padding: '0.9rem 1rem' }}>
                                                <div style={{ fontWeight: 600 }}>{row.employeeName || row.client?.name || 'Funcionário FAE'}</div>
                                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                    {row.employeeNuit ? `NUIT: ${row.employeeNuit}` : `Token: ${row.employeeToken || '---'}`} {row.organicCode ? `• Org: ${row.organicCode}` : ''}
                                                </div>
                                            </td>
                                            <td style={{ padding: '0.9rem 1rem', fontSize: '0.85rem' }}>
                                                <div>{row.startDate} → {row.endDate}</div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Rubrica {row.deductionCode}</div>
                                            </td>
                                            <td style={{ padding: '0.9rem 1rem', fontWeight: 700 }}>
                                                {Number(row.discountValue || 0).toLocaleString('pt-MZ')} MT
                                            </td>
                                            <td style={{ padding: '0.9rem 1rem', fontSize: '0.82rem', fontWeight: 600 }}>
                                                {OPERATING_LABELS[row.operatingType] || row.operatingType}
                                            </td>
                                            <td style={{ padding: '0.9rem 1rem' }}>
                                                <span style={{
                                                    display: 'inline-block', padding: '0.25rem 0.65rem', borderRadius: '9999px',
                                                    background: badge.bg, color: badge.color, fontSize: '0.74rem', fontWeight: 700
                                                }}>
                                                    {badge.label}
                                                </span>
                                            </td>
                                            <td style={{ padding: '0.9rem 1rem', textAlign: 'right' }}>
                                                <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                                                    <button type="button" className="btn-secondary" style={{ padding: '0.35rem 0.6rem', fontSize: '0.78rem' }} onClick={() => setDetailModal({ open: true, row })}>
                                                        Detalhes
                                                    </button>
                                                    {row.fixationStatus && row.fixationStatus !== '100' && row.operatingType !== 'D' && !row.reprocessed && (
                                                        <button type="button" className="btn-secondary" style={{ padding: '0.35rem 0.6rem', fontSize: '0.78rem', color: '#f59e0b' }} onClick={() => handleReprocess(row)}>
                                                            Reprocessar
                                                        </button>
                                                    )}
                                                    {row.fixationStatus === '100' && row.operatingType !== 'D' && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                className="btn-secondary"
                                                                style={{ padding: '0.35rem 0.6rem', fontSize: '0.78rem' }}
                                                                onClick={() => setEditModal({
                                                                    open: true,
                                                                    row,
                                                                    discountValue: String(row.discountValue),
                                                                    startDate: row.startDate,
                                                                    endDate: row.endDate,
                                                                    remarks: 'Alteração do valor mensal de desconto'
                                                                })}
                                                            >
                                                                <FiEdit2 size={13} /> Alterar (U)
                                                            </button>
                                                            <button type="button" className="btn-secondary" style={{ padding: '0.35rem 0.6rem', fontSize: '0.78rem', color: '#ef4444' }} onClick={() => handleCancelFixation(row)}>
                                                                <FiTrash2 size={13} /> Cancelar (D)
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* TAB 2: REALIZADOS & RECONCILIAÇÃO */}
            {activeTab === 'accomplished' && (
                <div style={{ display: 'grid', gap: '1.25rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
                        <form onSubmit={handleSingleReconcile} className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Reconciliar Retenção Individual</h3>
                            <input
                                type="text"
                                required
                                placeholder="Referência Bancária (ex: MCR123456789CR26001)"
                                value={reconcileForm.bankReference}
                                onChange={(e) => setReconcileForm((p) => ({ ...p, bankReference: e.target.value }))}
                                style={{ padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                            />
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                                <input
                                    type="text"
                                    placeholder="NUIT (opcional)"
                                    value={reconcileForm.employeeNuit}
                                    onChange={(e) => setReconcileForm((p) => ({ ...p, employeeNuit: e.target.value }))}
                                    style={{ padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                                <input
                                    type="number"
                                    required
                                    min="1"
                                    step="0.01"
                                    placeholder="Valor Retido (MT)"
                                    value={reconcileForm.amount}
                                    onChange={(e) => setReconcileForm((p) => ({ ...p, amount: e.target.value }))}
                                    style={{ padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                                <input
                                    type="number"
                                    min="1"
                                    max="12"
                                    value={reconcileForm.referenceMonth}
                                    onChange={(e) => setReconcileForm((p) => ({ ...p, referenceMonth: e.target.value }))}
                                    style={{ padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                                <input
                                    type="number"
                                    min="2020"
                                    value={reconcileForm.referenceYear}
                                    onChange={(e) => setReconcileForm((p) => ({ ...p, referenceYear: e.target.value }))}
                                    style={{ padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                            </div>
                            <button type="submit" className="btn-primary" disabled={reconciling}>
                                {reconciling ? 'A reconciliar...' : 'Reconciliar & Abater Parcela'}
                            </button>
                        </form>

                        <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Importação em Lote (Folha CEDSIF)</h3>
                            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                Cole linhas no formato: <code>NUIT; REFERENCIA; VALOR; MES; ANO</code>
                            </p>
                            <textarea
                                rows={4}
                                value={batchCsvText}
                                onChange={(e) => setBatchCsvText(e.target.value)}
                                placeholder="100200300; MCR100200300CR26001; 2500; 11; 2026"
                                style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)', fontFamily: 'monospace', fontSize: '0.82rem' }}
                            />
                            <button type="button" className="btn-secondary" disabled={reconciling || !batchCsvText.trim()} onClick={handleBatchReconcile}>
                                <FiUploadCloud style={{ marginRight: '0.4rem' }} /> Processar Lote de Retenções
                            </button>
                        </div>
                    </div>

                    <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-main)' }}>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>COMPETÊNCIA</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>REFERÊNCIA</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>CLIENTE / NUIT</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>VALOR RETIDO</th>
                                    <th style={{ padding: '0.9rem 1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>ESTADO RECONCILIAÇÃO</th>
                                </tr>
                            </thead>
                            <tbody>
                                {accomplishedList.length === 0 ? (
                                    <tr><td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Sem realizados reconciliados ainda.</td></tr>
                                ) : accomplishedList.map((item) => (
                                    <tr key={item._id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                                        <td style={{ padding: '0.9rem 1rem', fontWeight: 600 }}>{String(item.referenceMonth).padStart(2, '0')}/{item.referenceYear}</td>
                                        <td style={{ padding: '0.9rem 1rem', fontFamily: 'monospace' }}>{item.bankReference}</td>
                                        <td style={{ padding: '0.9rem 1rem' }}>{item.client?.name || 'N/A'} ({item.employeeNuit || '---'})</td>
                                        <td style={{ padding: '0.9rem 1rem', fontWeight: 700, color: '#10b981' }}>{Number(item.amount || 0).toLocaleString('pt-MZ')} MT</td>
                                        <td style={{ padding: '0.9rem 1rem' }}>
                                            <span style={{
                                                padding: '0.2rem 0.6rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 700,
                                                background: item.reconciliationStatus === 'matched' ? 'rgba(16,185,129,0.16)' : 'rgba(245,158,11,0.16)',
                                                color: item.reconciliationStatus === 'matched' ? '#10b981' : '#f59e0b'
                                            }}>
                                                {item.reconciliationStatus === 'matched' ? 'Reconciliado & Parcela Abatida' : 'Sem Crédito Associado'}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* TAB 3: CONFIGURAÇÃO API GATEWAY */}
            {activeTab === 'config' && canManageConfig && (
                <form onSubmit={handleSaveConfig} className="card" style={{ maxWidth: '780px', padding: '1.5rem', display: 'grid', gap: '1rem' }}>
                    <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Credenciais & Endpoints API Gateway e-SISTAFE (CEDSIF)</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Ambiente</label>
                            <select
                                value={configForm.mode}
                                onChange={(e) => setConfigForm((p) => ({ ...p, mode: e.target.value }))}
                                style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                            >
                                <option value="sandbox">Sandbox (Simulação)</option>
                                <option value="production">Produção (API Gateway Real)</option>
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Código Rubrica (deductionCode)</label>
                            <input
                                type="text"
                                value={configForm.deductionCode}
                                onChange={(e) => setConfigForm((p) => ({ ...p, deductionCode: e.target.value }))}
                                style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Prefixo Referência</label>
                            <input
                                type="text"
                                maxLength={6}
                                value={configForm.referencePrefix}
                                onChange={(e) => setConfigForm((p) => ({ ...p, referencePrefix: e.target.value.toUpperCase() }))}
                                style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                            />
                        </div>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>URL Autenticação (`apigateway.auth-url`)</label>
                        <input
                            type="url"
                            placeholder="https://apigateway.cedsif.gov.mz/auth"
                            value={configForm.authUrl}
                            onChange={(e) => setConfigForm((p) => ({ ...p, authUrl: e.target.value }))}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>URL Pedido Fixação (`apigateway.request-url`)</label>
                        <input
                            type="url"
                            placeholder="https://apigateway.cedsif.gov.mz/fixation/request"
                            value={configForm.requestUrl}
                            onChange={(e) => setConfigForm((p) => ({ ...p, requestUrl: e.target.value }))}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>URL Resposta (`apigateway.response-url`)</label>
                        <input
                            type="url"
                            placeholder="https://apigateway.cedsif.gov.mz/fixation/response"
                            value={configForm.responseUrl}
                            onChange={(e) => setConfigForm((p) => ({ ...p, responseUrl: e.target.value }))}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                            Chave Basic Auth (`apigateway.auth-key`) {configForm.hasAuthKey ? '• Já configurada' : ''}
                        </label>
                        <input
                            type="password"
                            placeholder={configForm.hasAuthKey ? 'Deixe vazio para manter a chave actual' : 'Cole a chave Base64 fornecida pelo CEDSIF'}
                            value={configForm.authKey}
                            onChange={(e) => setConfigForm((p) => ({ ...p, authKey: e.target.value }))}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                        />
                    </div>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <button type="submit" className="btn-primary" disabled={savingConfig}>
                            {savingConfig ? 'A guardar...' : 'Guardar Configuração'}
                        </button>
                        <button type="button" className="btn-secondary" disabled={testingConn} onClick={handleTestConnection}>
                            {testingConn ? 'A testar...' : 'Testar Ligação'}
                        </button>
                    </div>
                </form>
            )}

            {/* CREATE FIXATION MODAL */}
            {createModal && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                    <form onSubmit={handleSubmitFixation} className="card" style={{ width: '100%', maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', display: 'grid', gap: '0.9rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>Nova Fixação de Desconto (e-SISTAFE)</h2>
                            <button type="button" onClick={() => setCreateModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '1.2rem' }}>×</button>
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button type="button" className={createMode === 'nuit' ? 'btn-primary' : 'btn-secondary'} onClick={() => setCreateMode('nuit')}>Por Crédito / NUIT</button>
                            <button type="button" className={createMode === 'token' ? 'btn-primary' : 'btn-secondary'} onClick={() => setCreateMode('token')}>Por Token FAE</button>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem' }}>Associar a Crédito Existente (opcional)</label>
                            <select
                                value={createForm.creditId}
                                onChange={(e) => handleSelectCredit(e.target.value)}
                                style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                            >
                                <option value="">-- Selecionar crédito ou preencher manualmente --</option>
                                {eligibleCredits.map((c) => (
                                    <option key={c._id} value={c._id}>
                                        #{c.loanNumber || c._id.slice(-6)} • {c.client?.name} • {Number(c.amount || 0).toLocaleString('pt-MZ')} MT
                                    </option>
                                ))}
                            </select>
                        </div>

                        {createMode === 'token' ? (
                            <div>
                                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem' }}>Token de Autorização FAE *</label>
                                <input
                                    type="text"
                                    required
                                    value={createForm.employeeToken}
                                    onChange={(e) => setCreateForm((p) => ({ ...p, employeeToken: e.target.value }))}
                                    placeholder="Token fornecido pelo funcionário no Portal FAE"
                                    style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                            </div>
                        ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem' }}>NUIT (9 dígitos) *</label>
                                    <input
                                        type="text"
                                        required
                                        maxLength={9}
                                        value={createForm.employeeNuit}
                                        onChange={(e) => setCreateForm((p) => ({ ...p, employeeNuit: e.target.value.replace(/\D/g, '') }))}
                                        style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                    />
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem' }}>Código Orgânico *</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Ex: 27A001141"
                                        value={createForm.organicCode}
                                        onChange={(e) => setCreateForm((p) => ({ ...p, organicCode: e.target.value }))}
                                        style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                    />
                                </div>
                            </div>
                        )}

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem' }}>Valor Mensal (MT) *</label>
                                <input
                                    type="number"
                                    required
                                    min="1"
                                    step="0.01"
                                    value={createForm.discountValue}
                                    onChange={(e) => setCreateForm((p) => ({ ...p, discountValue: e.target.value }))}
                                    style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem' }}>Prazo (Meses) *</label>
                                <input
                                    type="number"
                                    required
                                    min="1"
                                    max="120"
                                    value={createForm.installments}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        const num = parseInt(val, 10);
                                        setCreateForm((p) => {
                                            if (!num || num < 1) return { ...p, installments: val };
                                            const period = computeFixationPeriod(num);
                                            const startMonth = p.startDate || period.startMonthInput;
                                            return {
                                                ...p,
                                                installments: val,
                                                startDate: startMonth,
                                                endDate: computeEndMonthFromStart(startMonth, num)
                                            };
                                        });
                                    }}
                                    style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                            </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem' }}>Mês Início (N+1) *</label>
                                <input
                                    type="month"
                                    required
                                    value={createForm.startDate}
                                    onChange={(e) => {
                                        const nextStart = e.target.value;
                                        const num = parseInt(createForm.installments, 10);
                                        setCreateForm((p) => ({
                                            ...p,
                                            startDate: nextStart,
                                            endDate: num >= 1 ? computeEndMonthFromStart(nextStart, num) : p.endDate
                                        }));
                                    }}
                                    style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem' }}>Mês Fim *</label>
                                <input
                                    type="month"
                                    required
                                    value={createForm.endDate}
                                    onChange={(e) => setCreateForm((p) => ({ ...p, endDate: e.target.value }))}
                                    style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                                />
                            </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem' }}>
                            <button type="button" className="btn-secondary" onClick={() => setCreateModal(false)}>Cancelar</button>
                            <button type="submit" className="btn-primary" disabled={submittingFixation}>
                                {submittingFixation ? 'A enviar...' : 'Submeter ao e-SISTAFE'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* UPDATE MODAL */}
            {editModal.open && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                    <form onSubmit={handleUpdateFixation} className="card" style={{ width: '100%', maxWidth: '460px', padding: '1.5rem', display: 'grid', gap: '0.9rem' }}>
                        <h3 style={{ margin: 0 }}>Alterar Fixação (U) • {editModal.row?.bankReference}</h3>
                        <input
                            type="number"
                            required
                            min="1"
                            step="0.01"
                            value={editModal.discountValue}
                            onChange={(e) => setEditModal((p) => ({ ...p, discountValue: e.target.value }))}
                            placeholder="Novo valor mensal (MT)"
                            style={{ padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                        />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                            <input
                                type="text"
                                required
                                value={editModal.startDate}
                                onChange={(e) => setEditModal((p) => ({ ...p, startDate: e.target.value }))}
                                placeholder="MMYYYY Início"
                                style={{ padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                            />
                            <input
                                type="text"
                                required
                                value={editModal.endDate}
                                onChange={(e) => setEditModal((p) => ({ ...p, endDate: e.target.value }))}
                                placeholder="MMYYYY Fim"
                                style={{ padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)' }}
                            />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                            <button type="button" className="btn-secondary" onClick={() => setEditModal({ open: false, row: null, discountValue: '', startDate: '', endDate: '', remarks: '' })}>Cancelar</button>
                            <button type="submit" className="btn-primary">Enviar Alteração (U)</button>
                        </div>
                    </form>
                </div>
            )}

            {/* DETAIL MODAL */}
            {detailModal.open && detailModal.row && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                    <div className="card" style={{ width: '100%', maxWidth: '520px', padding: '1.5rem' }}>
                        <h3 style={{ marginTop: 0 }}>Detalhe da Fixação e-SISTAFE</h3>
                        <p><strong>Referência:</strong> {detailModal.row.bankReference}</p>
                        <p><strong>Business Code:</strong> {detailModal.row.businessCode || '---'}</p>
                        <p><strong>Operação:</strong> {OPERATING_LABELS[detailModal.row.operatingType]}</p>
                        <p><strong>Período:</strong> {detailModal.row.startDate} a {detailModal.row.endDate}</p>
                        <p><strong>Observações:</strong> {detailModal.row.remarks}</p>
                        {detailModal.row.reason && (
                            <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(239,68,68,0.14)', color: '#f87171', marginTop: '0.5rem' }}>
                                <strong>Motivo Retornado:</strong> {detailModal.row.reason}
                            </div>
                        )}
                        <div style={{ textAlign: 'right', marginTop: '1rem' }}>
                            <button type="button" className="btn-primary" onClick={() => setDetailModal({ open: false, row: null })}>Fechar</button>
                        </div>
                    </div>
                </div>
            )}

            <Modal
                isOpen={feedbackModal.isOpen}
                onClose={() => setFeedbackModal((p) => ({ ...p, isOpen: false }))}
                title={feedbackModal.title}
                message={feedbackModal.message}
                type={feedbackModal.type}
            />
        </Layout>
    );
};

export default EsistafeRetention;
