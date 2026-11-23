import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../api';
import Modal from '../components/Modal';
import { 
    FiShield, 
    FiUsers, 
    FiTrendingUp, 
    FiAlertTriangle, 
    FiCheckCircle, 
    FiClock, 
    FiSearch, 
    FiFilter, 
    FiEdit3, 
    FiRefreshCw, 
    FiDollarSign, 
    FiCheck, 
    FiX,
    FiList,
    FiUser
} from 'react-icons/fi';

const RiskManagement = () => {
    const navigate = useNavigate();
    const [clients, setClients] = useState([]);
    const [reports, setReports] = useState(null);
    const [loading, setLoading] = useState(true);
    const [evaluatingId, setEvaluatingId] = useState(null);
    const [search, setSearch] = useState('');
    const [selectedTier, setSelectedTier] = useState('');
    const [selectedStatus, setSelectedStatus] = useState('');

    // Modal de Revisão / Ajuste de Limite
    const [reviewModalOpen, setReviewModalOpen] = useState(false);
    const [activeClient, setActiveClient] = useState(null);
    const [reviewAction, setReviewAction] = useState('approve'); // 'approve' | 'reject' | 'adjust'
    const [adjustedLimit, setAdjustedLimit] = useState('');
    const [rationale, setRationale] = useState('');
    const [submittingReview, setSubmittingReview] = useState(false);

    // Modal de Feedback genérico
    const [feedbackModal, setFeedbackModal] = useState({ isOpen: false, title: '', message: '', type: 'success' });

    useEffect(() => {
        fetchData();
        fetchReports();
    }, [selectedTier, selectedStatus]);

    const fetchData = async () => {
        try {
            setLoading(true);
            const params = {};
            if (search) params.search = search;
            if (selectedTier) params.tier = selectedTier;
            if (selectedStatus) params.status = selectedStatus;

            const res = await api.get('/risk/credit-limits', { params });
            if (res.data?.success) {
                setClients(res.data.data || []);
            }
        } catch (error) {
            console.error('Erro ao carregar dados de risco:', error);
            setFeedbackModal({
                isOpen: true,
                title: 'Erro',
                message: error.response?.data?.message || 'Falha ao carregar dados de risco e limites.',
                type: 'error'
            });
        } finally {
            setLoading(false);
        }
    };

    const fetchReports = async () => {
        try {
            const res = await api.get('/risk/reports');
            if (res.data?.success) {
                setReports(res.data.data);
            }
        } catch (error) {
            console.error('Erro ao carregar relatórios de risco:', error);
        }
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        fetchData();
    };

    const handleEvaluate = async (clientId) => {
        try {
            setEvaluatingId(clientId);
            const res = await api.post(`/risk/credit-limits/${clientId}/evaluate`);
            if (res.data?.success) {
                setFeedbackModal({
                    isOpen: true,
                    title: 'Avaliação Concluída',
                    message: 'O perfil do cliente foi reavaliado com base nas regras do motor de crédito.',
                    type: 'success'
                });
                fetchData();
                fetchReports();
            }
        } catch (error) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro na Avaliação',
                message: error.response?.data?.message || 'Erro ao reavaliar cliente.',
                type: 'error'
            });
        } finally {
            setEvaluatingId(null);
        }
    };

    const openReviewModal = (client) => {
        setActiveClient(client);
        setReviewAction(client.proposedLimit ? 'approve' : 'adjust');
        setAdjustedLimit(client.proposedLimit ? String(client.proposedLimit) : String(client.currentLimit));
        setRationale(client.proposalRationale || '');
        setReviewModalOpen(true);
    };

    const handleReviewSubmit = async (e) => {
        e.preventDefault();
        if (!rationale.trim() || rationale.trim().length < 5) {
            setFeedbackModal({
                isOpen: true,
                title: 'Justificação Obrigatória',
                message: 'Por favor, insira uma justificação detalhada para esta alteração de limite.',
                type: 'warning'
            });
            return;
        }

        setSubmittingReview(true);
        try {
            const payload = {
                action: reviewAction,
                newLimit: parseFloat(adjustedLimit),
                rationale: rationale.trim()
            };

            const res = await api.post(`/risk/credit-limits/${activeClient._id}/review`, payload);
            if (res.data?.success) {
                setReviewModalOpen(false);
                setFeedbackModal({
                    isOpen: true,
                    title: 'Decisão Registada',
                    message: res.data.message || 'Decisão gravada com sucesso em auditoria.',
                    type: 'success'
                });
                fetchData();
                fetchReports();
            }
        } catch (error) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro',
                message: error.response?.data?.message || 'Não foi possível registrar a decisão.',
                type: 'error'
            });
        } finally {
            setSubmittingReview(false);
        }
    };

    const getTierBadge = (tier) => {
        switch (tier) {
            case 'level_3':
                return { bg: '#dcfce7', color: '#15803d', label: 'Nível 3 — Recorrente' };
            case 'level_2':
                return { bg: '#dbeafe', color: '#1d4ed8', label: 'Nível 2 — Positivo' };
            default:
                return { bg: '#f1f5f9', color: '#475569', label: 'Nível 1 — Novo' };
        }
    };

    return (
        <Layout>
            <div style={{ marginBottom: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                    <div style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '12px',
                        backgroundColor: '#fee2e2',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#dc2626'
                    }}>
                        <FiShield size={22} />
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0 }}>Gestão de Risco e Limites de Crédito</h1>
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                            Monitorização da carteira, evolução progressiva de limites e auditoria de decisões
                        </span>
                    </div>
                </div>
            </div>

            {/* CARDS DE INDICADORES DE RISCO */}
            {reports && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
                    <div className="card" style={{ padding: '1.25rem', borderRadius: '14px' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total de Clientes</span>
                        <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '4px', color: 'var(--text-heading)' }}>
                            {reports.clients?.total || 0}
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            N1: {reports.clients?.level1} | N2: {reports.clients?.level2} | N3: {reports.clients?.level3}
                        </span>
                    </div>

                    <div className="card" style={{ padding: '1.25rem', borderRadius: '14px', borderLeft: '4px solid var(--blue-highlight)' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Exposição Total Ativa</span>
                        <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '4px', color: 'var(--blue-highlight)' }}>
                            {(reports.portfolio?.totalExposure || 0).toLocaleString('pt-MZ')} MT
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Capital alocado em crédito ativo</span>
                    </div>

                    <div className="card" style={{ padding: '1.25rem', borderRadius: '14px', borderLeft: '4px solid #f59e0b' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Propostas de Aumento</span>
                        <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '4px', color: '#d97706' }}>
                            {reports.clients?.pendingProposals || 0}
                        </div>
                        <span style={{ fontSize: '0.75rem', color: '#b45309' }}>Aguardando validação do operador</span>
                    </div>

                    <div className="card" style={{ padding: '1.25rem', borderRadius: '14px', borderLeft: '4px solid #dc2626' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Taxa de Incumprimento</span>
                        <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '4px', color: '#dc2626' }}>
                            {reports.portfolio?.defaultRate || 0}%
                        </div>
                        <span style={{ fontSize: '0.75rem', color: '#991b1b' }}>
                            {reports.clients?.suspendedIncreases || 0} cliente(s) c/ aumento suspenso
                        </span>
                    </div>
                </div>
            )}

            {/* FILTROS E BUSCA */}
            <div className="card" style={{ padding: '1.25rem', borderRadius: '16px', marginBottom: '1.5rem' }}>
                <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ flex: 1, minWidth: '240px', position: 'relative' }}>
                        <input
                            type="text"
                            className="form-control"
                            placeholder="Buscar por nome, telefone, email ou BI..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            style={{ paddingLeft: '2.5rem' }}
                        />
                        <FiSearch style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    </div>

                    <div style={{ minWidth: '180px' }}>
                        <select
                            className="form-control"
                            value={selectedTier}
                            onChange={(e) => setSelectedTier(e.target.value)}
                        >
                            <option value="">Todos os Níveis</option>
                            <option value="level_1">Nível 1 — Novo Cliente</option>
                            <option value="level_2">Nível 2 — Histórico Positivo</option>
                            <option value="level_3">Nível 3 — Recorrente</option>
                        </select>
                    </div>

                    <div style={{ minWidth: '180px' }}>
                        <select
                            className="form-control"
                            value={selectedStatus}
                            onChange={(e) => setSelectedStatus(e.target.value)}
                        >
                            <option value="">Todos os Estados</option>
                            <option value="proposed">Com Proposta de Aumento</option>
                            <option value="suspended">Aumento Suspenso (Atrasos)</option>
                        </select>
                    </div>

                    <button type="submit" className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <FiFilter /> Filtrar
                    </button>

                    {(search || selectedTier || selectedStatus) && (
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => { setSearch(''); setSelectedTier(''); setSelectedStatus(''); }}
                        >
                            Limpar
                        </button>
                    )}
                </form>
            </div>

            {/* TABELA DE GESTÃO DE RISCO E LIMITES */}
            <div className="card" style={{ padding: 0, borderRadius: '16px', overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto' }}>
                    <table className="table" style={{ width: '100%', borderCollapse: 'collapse', margin: 0 }}>
                        <thead>
                            <tr style={{ backgroundColor: 'var(--bg-main)', borderBottom: '1px solid var(--border-light)', textAlign: 'left' }}>
                                <th style={{ padding: '1rem', fontSize: '0.85rem', fontWeight: 800 }}>Cliente</th>
                                <th style={{ padding: '1rem', fontSize: '0.85rem', fontWeight: 800 }}>Nível / Classificação</th>
                                <th style={{ padding: '1rem', fontSize: '0.85rem', fontWeight: 800 }}>Limite Atual</th>
                                <th style={{ padding: '1rem', fontSize: '0.85rem', fontWeight: 800 }}>Créditos Pagos</th>
                                <th style={{ padding: '1rem', fontSize: '0.85rem', fontWeight: 800 }}>Pontualidade</th>
                                <th style={{ padding: '1rem', fontSize: '0.85rem', fontWeight: 800 }}>Proposta / Estado</th>
                                <th style={{ padding: '1rem', fontSize: '0.85rem', fontWeight: 800, textAlign: 'right' }}>Ações</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr>
                                    <td colSpan="7" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                                        A carregar clientes e dados de risco...
                                    </td>
                                </tr>
                            ) : clients.length === 0 ? (
                                <tr>
                                    <td colSpan="7" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                                        Nenhum cliente encontrado com os filtros selecionados.
                                    </td>
                                </tr>
                            ) : (
                                clients.map((client) => {
                                    const tierBadge = getTierBadge(client.tier);
                                    const isEvaluating = evaluatingId === client._id;

                                    return (
                                        <tr key={client._id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                                            <td style={{ padding: '1rem' }}>
                                                <div style={{ fontWeight: 800, color: 'var(--text-heading)' }}>{client.name}</div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                    {client.phone} | BI: {client.identityDocument || 'N/A'}
                                                </div>
                                            </td>

                                            <td style={{ padding: '1rem' }}>
                                                <span style={{
                                                    fontSize: '0.75rem',
                                                    fontWeight: 800,
                                                    backgroundColor: tierBadge.bg,
                                                    color: tierBadge.color,
                                                    padding: '4px 10px',
                                                    borderRadius: '8px',
                                                    display: 'inline-block'
                                                }}>
                                                    {tierBadge.label}
                                                </span>
                                            </td>

                                            <td style={{ padding: '1rem' }}>
                                                <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--blue-highlight)' }}>
                                                    {(client.currentLimit || 0).toLocaleString('pt-MZ')} MT
                                                </div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                    Teto: {(client.maxAllowedLimit || 0).toLocaleString('pt-MZ')} MT
                                                </div>
                                            </td>

                                            <td style={{ padding: '1rem' }}>
                                                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                                                    {client.totalPaidCreditsCount} liquidados
                                                </div>
                                                <div style={{ fontSize: '0.7rem', color: client.delinquencyHistoryCount > 0 ? '#f87171' : 'var(--text-muted)' }}>
                                                    {client.delinquencyHistoryCount > 0 ? `${client.delinquencyHistoryCount} atraso(s) no histórico` : 'Sem atrasos'}
                                                </div>
                                            </td>

                                            <td style={{ padding: '1rem' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    <div style={{
                                                        width: '8px',
                                                        height: '8px',
                                                        borderRadius: '4px',
                                                        backgroundColor: client.onTimePaymentRate >= 90 ? '#10b981' : (client.onTimePaymentRate >= 70 ? '#f59e0b' : '#ef4444')
                                                    }} />
                                                    <span style={{ fontWeight: 800, fontSize: '0.9rem', color: client.onTimePaymentRate >= 90 ? '#10b981' : '#f87171' }}>
                                                        {client.onTimePaymentRate}%
                                                    </span>
                                                </div>
                                            </td>

                                            <td style={{ padding: '1rem' }}>
                                                {client.increaseSuspended ? (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#f87171' }}>
                                                        <FiAlertTriangle size={14} />
                                                        <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>Aumento Suspenso</span>
                                                    </div>
                                                ) : client.proposalStatus === 'proposed' && client.proposedLimit ? (
                                                    <div>
                                                        <span style={{
                                                            fontSize: '0.75rem',
                                                            fontWeight: 800,
                                                            backgroundColor: '#fef3c7',
                                                            color: '#b45309',
                                                            padding: '3px 8px',
                                                            borderRadius: '6px',
                                                            display: 'inline-block'
                                                        }}>
                                                            Sugerido: {(client.proposedLimit || 0).toLocaleString('pt-MZ')} MT
                                                        </span>
                                                        <div style={{ fontSize: '0.7rem', color: '#fbbf24', marginTop: '2px' }} title={client.proposalRationale}>
                                                            Proposta pendente
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Regular</span>
                                                )}
                                            </td>

                                            <td style={{ padding: '1rem', textAlign: 'right' }}>
                                                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.5rem' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => navigate(`/clients/${client._id}`)}
                                                        title="Visualizar detalhes do perfil do cliente"
                                                        style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '5px',
                                                            padding: '6px 11px',
                                                            borderRadius: '8px',
                                                            backgroundColor: 'rgba(56, 189, 248, 0.12)',
                                                            border: '1px solid rgba(56, 189, 248, 0.35)',
                                                            color: 'var(--blue-highlight)',
                                                            fontWeight: 700,
                                                            fontSize: '0.8rem',
                                                            cursor: 'pointer',
                                                            transition: 'all 0.2s'
                                                        }}
                                                    >
                                                        <FiUser size={14} />
                                                        Ver Perfil
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline"
                                                        onClick={() => handleEvaluate(client._id)}
                                                        disabled={isEvaluating}
                                                        title="Recalcular métricas e elegibilidade agora"
                                                        style={{ padding: '6px 10px' }}
                                                    >
                                                        <FiRefreshCw className={isEvaluating ? 'spin' : ''} size={14} />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-primary"
                                                        onClick={() => openReviewModal(client)}
                                                        style={{
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            gap: '4px',
                                                            padding: '6px 12px',
                                                            fontWeight: 700,
                                                            fontSize: '0.8rem'
                                                        }}
                                                    >
                                                        <FiEdit3 size={14} />
                                                        {client.proposalStatus === 'proposed' ? 'Decidir' : 'Ajustar Limite'}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* MODAL DE REVISÃO / AJUSTE DE LIMITE */}
            {reviewModalOpen && activeClient && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(2, 6, 23, 0.8)',
                    backdropFilter: 'blur(6px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 9999,
                    padding: '1rem'
                }}>
                    <div style={{
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-light)',
                        color: 'var(--text-main)',
                        borderRadius: '20px',
                        maxWidth: '560px',
                        width: '100%',
                        padding: '2rem',
                        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.55)',
                        maxHeight: '90vh',
                        overflowY: 'auto'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <div style={{
                                    width: '38px',
                                    height: '38px',
                                    borderRadius: '10px',
                                    backgroundColor: 'rgba(56, 189, 248, 0.14)',
                                    color: 'var(--blue-highlight)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}>
                                    <FiShield size={20} />
                                </div>
                                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-heading)' }}>
                                    Decisão de Limite de Crédito
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setReviewModalOpen(false)}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '0.25rem' }}
                            >
                                <FiX size={22} />
                            </button>
                        </div>

                        {/* Dados do Cliente */}
                        <div style={{
                            backgroundColor: 'var(--bg-main)',
                            padding: '1rem 1.15rem',
                            borderRadius: '14px',
                            marginBottom: '1.25rem',
                            border: '1px solid var(--border-light)'
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                                <div style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--text-heading)' }}>{activeClient.name}</div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setReviewModalOpen(false);
                                        navigate(`/clients/${activeClient._id}`);
                                    }}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        background: 'none',
                                        border: 'none',
                                        padding: 0,
                                        color: 'var(--blue-highlight)',
                                        fontSize: '0.8rem',
                                        fontWeight: 700,
                                        cursor: 'pointer'
                                    }}
                                >
                                    <FiUser size={13} />
                                    Ver Perfil
                                </button>
                            </div>
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                Classificação: <strong style={{ color: 'var(--text-main)' }}>{activeClient.tierLabel}</strong> | Limite Atual: <strong style={{ color: 'var(--blue-highlight)' }}>{(activeClient.currentLimit || 0).toLocaleString('pt-MZ')} MT</strong>
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                Créditos Pagos: <strong style={{ color: 'var(--text-main)' }}>{activeClient.totalPaidCreditsCount}</strong> | Pontualidade: <strong style={{ color: activeClient.onTimePaymentRate >= 90 ? '#10b981' : '#f87171' }}>{activeClient.onTimePaymentRate}%</strong>
                            </div>
                        </div>

                        <form onSubmit={handleReviewSubmit}>
                            {/* Seleção da Ação */}
                            <div style={{ marginBottom: '1.25rem' }}>
                                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 800, marginBottom: '0.5rem', color: 'var(--text-heading)' }}>
                                    Selecione a Decisão *
                                </label>
                                <div style={{ display: 'grid', gridTemplateColumns: activeClient.proposedLimit ? '1fr 1fr 1fr' : '1fr 1fr', gap: '0.6rem' }}>
                                    {activeClient.proposedLimit && (
                                        <button
                                            type="button"
                                            onClick={() => { setReviewAction('approve'); setAdjustedLimit(String(activeClient.proposedLimit)); }}
                                            style={{
                                                padding: '0.75rem',
                                                borderRadius: '10px',
                                                border: reviewAction === 'approve' ? '1.5px solid #10b981' : '1px solid var(--border-light)',
                                                backgroundColor: reviewAction === 'approve' ? 'rgba(16, 185, 129, 0.15)' : 'var(--bg-main)',
                                                color: reviewAction === 'approve' ? '#10b981' : 'var(--text-muted)',
                                                fontWeight: 800,
                                                fontSize: '0.85rem',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s'
                                            }}
                                        >
                                            ✓ Aprovar Sugestão
                                        </button>
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => setReviewAction('adjust')}
                                        style={{
                                            padding: '0.75rem',
                                            borderRadius: '10px',
                                            border: reviewAction === 'adjust' ? '1.5px solid var(--blue-highlight)' : '1px solid var(--border-light)',
                                            backgroundColor: reviewAction === 'adjust' ? 'rgba(56, 189, 248, 0.15)' : 'var(--bg-main)',
                                            color: reviewAction === 'adjust' ? 'var(--blue-highlight)' : 'var(--text-muted)',
                                            fontWeight: 800,
                                            fontSize: '0.85rem',
                                            cursor: 'pointer',
                                            transition: 'all 0.2s'
                                        }}
                                    >
                                        ✎ Ajustar Manual
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setReviewAction('reject')}
                                        style={{
                                            padding: '0.75rem',
                                            borderRadius: '10px',
                                            border: reviewAction === 'reject' ? '1.5px solid #ef4444' : '1px solid var(--border-light)',
                                            backgroundColor: reviewAction === 'reject' ? 'rgba(239, 68, 68, 0.15)' : 'var(--bg-main)',
                                            color: reviewAction === 'reject' ? '#f87171' : 'var(--text-muted)',
                                            fontWeight: 800,
                                            fontSize: '0.85rem',
                                            cursor: 'pointer',
                                            transition: 'all 0.2s'
                                        }}
                                    >
                                        ✕ Rejeitar Aumento
                                    </button>
                                </div>
                            </div>

                            {/* Campo de Novo Limite (se aprovar ou ajustar) */}
                            {reviewAction !== 'reject' && (
                                <div style={{ marginBottom: '1.25rem' }}>
                                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 800, marginBottom: '0.45rem', color: 'var(--text-heading)' }}>
                                        Novo Limite Autorizado (MT) *
                                    </label>
                                    <input
                                        type="number"
                                        className="form-control"
                                        min="100"
                                        step="100"
                                        value={adjustedLimit}
                                        onChange={(e) => setAdjustedLimit(e.target.value)}
                                        disabled={reviewAction === 'approve'}
                                        required
                                        style={{
                                            width: '100%',
                                            backgroundColor: 'var(--bg-main)',
                                            border: '1px solid var(--border-light)',
                                            color: 'var(--text-heading)',
                                            borderRadius: '12px',
                                            padding: '0.75rem 1rem',
                                            fontSize: '1.1rem',
                                            fontWeight: 800,
                                            outline: 'none'
                                        }}
                                    />
                                    <small style={{ display: 'block', marginTop: '0.35rem', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                                        {reviewAction === 'approve'
                                            ? `Valor calculado pelo motor: ${(activeClient.proposedLimit || 0).toLocaleString('pt-MZ')} MT`
                                            : `Defina o montante autorizado para este cliente (máx: ${(activeClient.maxAllowedLimit || 0).toLocaleString('pt-MZ')} MT)`}
                                    </small>
                                </div>
                            )}

                            {/* Justificação Obrigatória */}
                            <div style={{ marginBottom: '1.5rem' }}>
                                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 800, marginBottom: '0.45rem', color: 'var(--text-heading)' }}>
                                    Justificação da Decisão * (Obrigatório para Auditoria)
                                </label>
                                <textarea
                                    className="form-control"
                                    rows="3"
                                    placeholder="Ex: Cliente com comprovativo de renda verificado, regularidade em pagamentos anteriores..."
                                    value={rationale}
                                    onChange={(e) => setRationale(e.target.value)}
                                    required
                                    style={{
                                        width: '100%',
                                        backgroundColor: 'var(--bg-main)',
                                        border: '1px solid var(--border-light)',
                                        color: 'var(--text-heading)',
                                        borderRadius: '12px',
                                        padding: '0.75rem 1rem',
                                        fontSize: '0.88rem',
                                        lineHeight: 1.45,
                                        outline: 'none'
                                    }}
                                />
                                <small style={{ display: 'block', marginTop: '0.35rem', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                                    Esta justificativa ficará registada permanentemente nos logs de auditoria da instituição.
                                </small>
                            </div>

                            {/* Histórico Anterior */}
                            {activeClient.history && activeClient.history.length > 0 && (
                                <div style={{ marginBottom: '1.5rem', borderTop: '1px solid var(--border-light)', paddingTop: '1rem' }}>
                                    <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <FiList size={13} /> Histórico de Alterações Anteriores
                                    </div>
                                    <div style={{
                                        maxHeight: '130px',
                                        overflowY: 'auto',
                                        fontSize: '0.78rem',
                                        backgroundColor: 'var(--bg-main)',
                                        border: '1px solid var(--border-light)',
                                        color: 'var(--text-main)',
                                        padding: '0.65rem 0.8rem',
                                        borderRadius: '10px'
                                    }}>
                                        {activeClient.history.map((h, i) => (
                                            <div key={i} style={{
                                                borderBottom: i !== activeClient.history.length - 1 ? '1px solid var(--border-light)' : 'none',
                                                paddingBottom: i !== activeClient.history.length - 1 ? '6px' : 0,
                                                marginBottom: i !== activeClient.history.length - 1 ? '6px' : 0
                                            }}>
                                                <strong>{new Date(h.date).toLocaleDateString('pt-MZ')}</strong>: {h.previousLimit} MT → <strong style={{ color: 'var(--blue-highlight)' }}>{h.newLimit} MT</strong> por <em>{h.changedByName || 'Operador'}</em>
                                                <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>"{h.rationale}"</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Botões */}
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                <button
                                    type="button"
                                    onClick={() => setReviewModalOpen(false)}
                                    disabled={submittingReview}
                                    style={{
                                        backgroundColor: 'var(--bg-main)',
                                        border: '1px solid var(--border-light)',
                                        color: 'var(--text-main)',
                                        borderRadius: '10px',
                                        padding: '0.7rem 1.25rem',
                                        fontWeight: 700,
                                        cursor: submittingReview ? 'not-allowed' : 'pointer'
                                    }}
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={submittingReview}
                                    style={{
                                        backgroundColor: reviewAction === 'reject' ? '#dc2626' : (reviewAction === 'approve' ? '#059669' : '#0284c7'),
                                        color: '#ffffff',
                                        border: 'none',
                                        borderRadius: '10px',
                                        padding: '0.7rem 1.4rem',
                                        fontWeight: 800,
                                        cursor: submittingReview ? 'not-allowed' : 'pointer',
                                        boxShadow: reviewAction === 'reject'
                                            ? '0 4px 12px rgba(220, 38, 38, 0.3)'
                                            : (reviewAction === 'approve' ? '0 4px 12px rgba(5, 150, 105, 0.3)' : '0 4px 12px rgba(2, 132, 199, 0.35)'),
                                        opacity: submittingReview ? 0.65 : 1
                                    }}
                                >
                                    {submittingReview ? 'A gravar decisão...' : 'Confirmar e Gravar'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <Modal
                isOpen={feedbackModal.isOpen}
                title={feedbackModal.title}
                message={feedbackModal.message}
                type={feedbackModal.type}
                onClose={() => setFeedbackModal({ ...feedbackModal, isOpen: false })}
            />
        </Layout>
    );
};

export default RiskManagement;
