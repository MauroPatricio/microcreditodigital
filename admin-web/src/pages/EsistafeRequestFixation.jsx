import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiRefreshCw, FiSearch, FiSend, FiLock, FiArrowRight, FiAlertCircle, FiCheckCircle } from 'react-icons/fi';
import Layout from '../components/Layout';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { computeFixationPeriod, formatCurrency, formatDate, getApiError } from '../utils/esistafeFormat';

const EsistafeRequestFixation = () => {
    const { user, hasFeature } = useAuth();
    const navigate = useNavigate();
    const hasAccess = user?.role === 'super_admin' || hasFeature('esistafe_retention');
    const canApprove = ['owner', 'admin', 'manager', 'approver', 'super_admin'].includes(user?.role);

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [includePending, setIncludePending] = useState(true);
    const [processingId, setProcessingId] = useState(null);
    const [feedback, setFeedback] = useState({ type: '', text: '' });

    const loadPendingCredits = useCallback(async () => {
        if (!hasAccess) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const res = await api.get('/esistafe/fixations/pending-credits', {
                params: { search: search || undefined, includePending: includePending ? 'true' : 'false' },
            });
            setItems(res.data?.data || []);
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setLoading(false);
        }
    }, [hasAccess, search, includePending]);

    useEffect(() => {
        loadPendingCredits();
    }, [loadPendingCredits]);

    const handleApproveCredit = async (cr) => {
        setProcessingId(cr.id);
        setFeedback({ type: '', text: '' });
        try {
            const res = await api.put(`/esistafe/credits/${cr.id}/approve`);
            setFeedback({ type: 'success', text: res.data?.message || 'Crédito aprovado!' });
            loadPendingCredits();
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setProcessingId(null);
        }
    };

    const handleRequestFixation = async (cr) => {
        if (!cr.nuit || !/^\d{9}$/.test(cr.nuit)) {
            setFeedback({
                type: 'danger',
                text: `O cliente ${cr.fullName} não possui um NUIT válido de 9 dígitos registado. Actualize o NUIT do cliente antes de fixar o desconto.`,
            });
            return;
        }
        setProcessingId(cr.id);
        setFeedback({ type: '', text: '' });
        try {
            const period = computeFixationPeriod(cr.installments || 1);

            const buildRes = await api.post('/esistafe/fixations/build-payload', {
                creditId: cr.id,
                employeeNuit: cr.nuit,
                organicCode: cr.organicCode || '0000',
                discountValue: cr.monthlyPayment,
                installments: cr.installments || 1,
                startDate: period.startDate,
                endDate: period.endDate,
                operatingType: 'C',
            });

            const gatewayPayload = buildRes.data?.data;

            const res = await api.post('/esistafe/fixations', {
                ...gatewayPayload,
                creditId: cr.id,
                employeeName: cr.fullName,
                organicDescription: cr.organicDescription || '',
                remarks: 'Criação do pedido de fixação de desconto de crédito',
            });
            const ref = res.data?.data?.bankReference || '';
            setFeedback({
                type: 'success',
                text: `Fixação de desconto registada com sucesso! Referência Bancária: ${ref}`,
            });
            loadPendingCredits();
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setProcessingId(null);
        }
    };

    if (!hasAccess) {
        return (
            <Layout>
                <div className="card" style={{ maxWidth: '720px', margin: '2rem auto', padding: '2.5rem', textAlign: 'center' }}>
                    <div style={{ width: 64, height: 64, borderRadius: 16, margin: '0 auto 1rem', background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <FiLock size={28} />
                    </div>
                    <h2 className="page-title" style={{ marginBottom: 8 }}>Funcionalidade Exclusiva Premium</h2>
                    <p className="page-subtitle" style={{ marginBottom: 20 }}>
                        A solicitação de fixação de desconto na fonte faz parte do pacote Premium.
                    </p>
                    <button type="button" className="btn btn-primary" onClick={() => navigate('/my-subscription')}>
                        <span>Fazer Upgrade</span>
                        <FiArrowRight size={15} />
                    </button>
                </div>
            </Layout>
        );
    }

    return (
        <Layout>
            <div className="page-header">
                <div>
                    <h2 className="page-title">Solicitar Fixação de Desconto de Crédito</h2>
                    <p className="page-subtitle">
                        Créditos aprovados prontos para envio de pedido de fixação de desconto na fonte (e-SISTAFE)
                    </p>
                </div>
                <button type="button" className="btn btn-secondary" onClick={loadPendingCredits}>
                    <FiRefreshCw size={15} />
                    <span>Actualizar</span>
                </button>
            </div>

            {feedback.text && (
                <div className={`alert alert-${feedback.type || 'info'}`}>
                    <FiAlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{feedback.text}</span>
                </div>
            )}

            <div className="card tqm-card">
                <div className="card-body">
                    <div className="toolbar">
                        <div className="search-box">
                            <FiSearch size={15} color="#64748b" />
                            <input
                                placeholder="Pesquisar por NUIT, nome ou nº do crédito..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 0 }}>
                            <input
                                type="checkbox"
                                checked={includePending}
                                onChange={(e) => setIncludePending(e.target.checked)}
                                style={{ width: 'auto' }}
                            />
                            <span>Mostrar também créditos pendentes de aprovação</span>
                        </label>
                    </div>

                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>NUIT</th>
                                    <th>Cliente / Funcionário</th>
                                    <th>Orgânico</th>
                                    <th>Montante</th>
                                    <th>Prestação Mensal</th>
                                    <th>Prestações</th>
                                    <th>Estado</th>
                                    <th>Data</th>
                                    <th>Acção</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={9} className="empty-state">A carregar...</td>
                                    </tr>
                                ) : items.length === 0 ? (
                                    <tr>
                                        <td colSpan={9} className="empty-state">
                                            Não existem créditos pendentes de fixação de desconto.
                                        </td>
                                    </tr>
                                ) : (
                                    items.map((cr) => (
                                        <tr key={cr.id}>
                                            <td><code>{cr.nuit || '—'}</code></td>
                                            <td style={{ fontWeight: 600 }}>
                                                {cr.fullName}
                                                {cr.loanNumber && <div style={{ fontSize: 11, color: '#64748b' }}>{cr.loanNumber}</div>}
                                            </td>
                                            <td>{cr.organicCode || '—'}</td>
                                            <td>{formatCurrency(cr.amountRequested)}</td>
                                            <td style={{ fontWeight: 600, color: '#0f4c81' }}>
                                                {formatCurrency(cr.monthlyPayment)}
                                            </td>
                                            <td>{cr.installments} meses</td>
                                            <td>
                                                <span className={`badge ${cr.status === 'pending' ? 'badge-warning' : 'badge-success'}`}>
                                                    {cr.status === 'pending' ? 'Pendente Aprovação' : 'Aprovado'}
                                                </span>
                                            </td>
                                            <td>{formatDate(cr.createdAt)}</td>
                                            <td>
                                                {cr.status === 'pending' ? (
                                                    canApprove ? (
                                                        <button
                                                            type="button"
                                                            className="btn btn-success btn-sm"
                                                            disabled={processingId === cr.id}
                                                            onClick={() => handleApproveCredit(cr)}
                                                        >
                                                            <FiCheckCircle size={13} />
                                                            <span>{processingId === cr.id ? 'A aprovar...' : 'Aprovar'}</span>
                                                        </button>
                                                    ) : (
                                                        <span style={{ fontSize: 12, color: '#64748b' }}>Aguarda aprovação</span>
                                                    )
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="btn btn-primary btn-sm"
                                                        disabled={processingId === cr.id}
                                                        onClick={() => handleRequestFixation(cr)}
                                                    >
                                                        <FiSend size={13} />
                                                        <span>{processingId === cr.id ? 'A processar...' : 'Fixar Desconto'}</span>
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </Layout>
    );
};

export default EsistafeRequestFixation;
