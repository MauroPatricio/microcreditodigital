import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiDollarSign, FiRefreshCw, FiSearch, FiLock, FiArrowRight, FiAlertCircle } from 'react-icons/fi';
import Layout from '../components/Layout';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDate, formatGrantMethod, getApiError } from '../utils/esistafeFormat';

const PAYMENT_METHODS = [
    'Transferência Bancária',
    'Cheque',
    'Numerário',
    'M-Pesa',
    'e-Mola',
];

const EsistafeGrantCredit = () => {
    const { user, hasFeature } = useAuth();
    const navigate = useNavigate();
    const hasAccess = user?.role === 'super_admin' || hasFeature('esistafe_retention');

    const [nuit, setNuit] = useState('');
    const [loading, setLoading] = useState(true);
    const [employee, setEmployee] = useState(null);
    const [credits, setCredits] = useState([]);
    const [methods, setMethods] = useState({});
    const [grantingId, setGrantingId] = useState(null);
    const [feedback, setFeedback] = useState({ type: '', text: '' });

    const loadAllGrantable = useCallback(async () => {
        if (!hasAccess) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const res = await api.get('/esistafe/credits/grantable');
            setEmployee(null);
            setCredits(res.data?.data?.credits || []);
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setLoading(false);
        }
    }, [hasAccess]);

    useEffect(() => {
        loadAllGrantable();
    }, [loadAllGrantable]);

    const handleSearch = async (e) => {
        e.preventDefault();
        setFeedback({ type: '', text: '' });
        const clean = nuit.trim();
        if (!clean) {
            loadAllGrantable();
            return;
        }
        if (!/^\d{9}$/.test(clean)) {
            setFeedback({ type: 'danger', text: 'Informe um NUIT válido com 9 dígitos.' });
            return;
        }
        setLoading(true);
        try {
            const res = await api.get(`/esistafe/credits/grantable/${clean}`);
            const data = res.data?.data || {};
            setEmployee(data.employee || null);
            setCredits(data.credits || []);
            if (!data.credits || data.credits.length === 0) {
                setFeedback({
                    type: 'warning',
                    text: 'Nenhum crédito com fixação confirmada (100) encontrado para este NUIT.',
                });
            }
        } catch (err) {
            setEmployee(null);
            setCredits([]);
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setLoading(false);
        }
    };

    const handleGrant = async (credit) => {
        const method = methods[credit.id] || PAYMENT_METHODS[0];
        setGrantingId(credit.id);
        setFeedback({ type: '', text: '' });
        try {
            const res = await api.post(`/esistafe/credits/${credit.id}/grant`, { method });
            setFeedback({ type: 'success', text: res.data?.message || `Crédito concedido com sucesso via ${method}!` });
            if (nuit.trim() && /^\d{9}$/.test(nuit.trim())) {
                const refreshed = await api.get(`/esistafe/credits/grantable/${nuit.trim()}`);
                setCredits(refreshed.data?.data?.credits || []);
            } else {
                loadAllGrantable();
            }
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setGrantingId(null);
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
                        A concessão de créditos com retenção na fonte faz parte do pacote Premium.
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
                    <h2 className="page-title">Conceder Crédito</h2>
                    <p className="page-subtitle">
                        Desembolso de créditos com fixação de desconto confirmada com sucesso (100)
                    </p>
                </div>
                <button type="button" className="btn btn-secondary" onClick={() => { setNuit(''); loadAllGrantable(); }}>
                    <FiRefreshCw size={15} />
                    <span>Ver Todos Elegíveis</span>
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
                    <form onSubmit={handleSearch} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <div className="form-group" style={{ minWidth: 260 }}>
                            <label className="form-label">Pesquisar por NUIT do Cliente / Funcionário</label>
                            <input
                                className="form-input"
                                maxLength={9}
                                placeholder="Ex: 107669159 (deixe vazio para ver todos)"
                                value={nuit}
                                onChange={(e) => setNuit(e.target.value.replace(/\D/g, ''))}
                            />
                        </div>
                        <button type="submit" className="btn btn-primary" disabled={loading}>
                            <FiSearch size={15} />
                            <span>{loading ? 'A pesquisar...' : 'Pesquisar Créditos Elegíveis'}</span>
                        </button>
                    </form>
                </div>
            </div>

            <div className="card tqm-card">
                <div className="card-header">
                    <h3 className="card-title">
                        {employee ? employee.fullName : 'Créditos com Fixação Confirmada (100)'}
                    </h3>
                    {employee ? (
                        <span className="badge badge-info">NUIT: {employee.nuit}</span>
                    ) : (
                        <span className="badge badge-info">{credits.length} registo(s)</span>
                    )}
                </div>
                <div className="card-body">
                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Cliente / NUIT</th>
                                    <th>Referência</th>
                                    <th>Montante</th>
                                    <th>Prestação</th>
                                    <th>Período</th>
                                    <th>Estado</th>
                                    <th>Método de Concessão</th>
                                    <th>Acção</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={8} className="empty-state">A carregar...</td>
                                    </tr>
                                ) : credits.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="empty-state">
                                            Sem créditos com fixação confirmada (100) encontrados.
                                        </td>
                                    </tr>
                                ) : (
                                    credits.map((c) => (
                                        <tr key={c.id}>
                                            <td>
                                                <div style={{ fontWeight: 600 }}>{c.fullName}</div>
                                                <div style={{ fontSize: 11, color: '#64748b' }}>NUIT: {c.nuit || '—'}</div>
                                            </td>
                                            <td><code>{c.bankReference}</code></td>
                                            <td style={{ fontWeight: 600 }}>{formatCurrency(c.amountRequested)}</td>
                                            <td>{formatCurrency(c.monthlyPayment)} ({c.installments}x)</td>
                                            <td>{c.startDate} → {c.endDate}</td>
                                            <td>
                                                {c.isGranted ? (
                                                    <span className="badge badge-success">
                                                        Concedido ({formatDate(c.grantDate)})
                                                    </span>
                                                ) : (
                                                    <span className="badge badge-warning">Pronto a Conceder</span>
                                                )}
                                            </td>
                                            <td>
                                                {c.isGranted ? (
                                                    <span>{formatGrantMethod(c.grantMethod)}</span>
                                                ) : (
                                                    <select
                                                        className="form-select"
                                                        style={{ minWidth: 180 }}
                                                        value={methods[c.id] || PAYMENT_METHODS[0]}
                                                        onChange={(e) => setMethods({ ...methods, [c.id]: e.target.value })}
                                                    >
                                                        {PAYMENT_METHODS.map((m) => (
                                                            <option key={m} value={m}>{m}</option>
                                                        ))}
                                                    </select>
                                                )}
                                            </td>
                                            <td>
                                                {c.isGranted ? (
                                                    <span style={{ color: '#059669', fontWeight: 600 }}>Concluído</span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="btn btn-success btn-sm"
                                                        disabled={grantingId === c.id}
                                                        onClick={() => handleGrant(c)}
                                                    >
                                                        <FiDollarSign size={13} />
                                                        <span>{grantingId === c.id ? 'A conceder...' : 'Conceder'}</span>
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

export default EsistafeGrantCredit;
