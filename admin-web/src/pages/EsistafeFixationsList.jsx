import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    FiCheckCircle, FiEdit3, FiRefreshCw, FiRotateCcw, FiSearch, FiXCircle, FiLock, FiArrowRight, FiAlertCircle
} from 'react-icons/fi';
import Layout from '../components/Layout';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import {
    formatCurrency,
    formatFixationStatus,
    getApiError,
    normalizeFixationStatus
} from '../utils/esistafeFormat';

const EsistafeFixationsList = () => {
    const { user, hasFeature } = useAuth();
    const navigate = useNavigate();
    const hasAccess = user?.role === 'super_admin' || hasFeature('esistafe_retention');

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [feedback, setFeedback] = useState({ type: '', text: '' });

    // Modal Actualizar
    const [editTarget, setEditTarget] = useState(null);
    const [editForm, setEditForm] = useState({ startDate: '', endDate: '', discountValue: '', remarks: '' });

    // Modal Cancelar / Rejeitar
    const [reasonModal, setReasonModal] = useState(null); // { type: 'cancel' | 'reject', item }
    const [reasonText, setReasonText] = useState('');

    const loadFixations = useCallback(async () => {
        if (!hasAccess) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const res = await api.get('/esistafe/fixations', {
                params: {
                    limit: 100,
                    search: search || undefined,
                    status: statusFilter || undefined,
                },
            });
            setItems(res.data?.data?.fixations || []);
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setLoading(false);
        }
    }, [hasAccess, search, statusFilter]);

    useEffect(() => {
        loadFixations();
    }, [loadFixations]);

    const handleSyncGateway = async () => {
        setSyncing(true);
        setFeedback({ type: '', text: '' });
        try {
            const res = await api.post('/esistafe/fixations/sync');
            setFeedback({ type: 'success', text: res.data?.message || 'Estado sincronizado com o e-SISTAFE.' });
            loadFixations();
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setSyncing(false);
        }
    };

    const handleConfirmSuccess = async (item) => {
        setFeedback({ type: '', text: '' });
        try {
            const res = await api.put(`/esistafe/fixations/${item._id}/status`, {
                fixationStatus: '100',
                reason: 'Fixação confirmada com sucesso',
            });
            setFeedback({
                type: 'success',
                text: res.data?.message || `Fixação ${item.bankReference} confirmada com sucesso (100). Crédito pronto para concessão.`,
            });
            loadFixations();
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        }
    };

    const handleSaveEdit = async () => {
        if (!editTarget) return;
        setFeedback({ type: '', text: '' });
        try {
            await api.put(`/esistafe/fixations/${editTarget._id}`, {
                startDate: editForm.startDate,
                endDate: editForm.endDate,
                discountValue: Number(editForm.discountValue),
                remarks: editForm.remarks,
            });
            setFeedback({ type: 'success', text: 'Fixação de desconto actualizada com sucesso.' });
            setEditTarget(null);
            loadFixations();
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        }
    };

    const handleReasonSubmit = async () => {
        if (!reasonModal || !reasonText.trim()) {
            setFeedback({ type: 'danger', text: 'Informe o motivo.' });
            return;
        }
        setFeedback({ type: '', text: '' });
        try {
            const nextStatus = reasonModal.type === 'cancel' ? 'CANCELADO' : 'REJEITADO';
            await api.put(`/esistafe/fixations/${reasonModal.item._id}/status`, {
                fixationStatus: nextStatus,
                reason: reasonText.trim(),
            });
            setFeedback({
                type: 'success',
                text: reasonModal.type === 'cancel' ? 'Fixação de desconto cancelada.' : 'Fixação marcada como rejeitada.',
            });
            setReasonModal(null);
            setReasonText('');
            loadFixations();
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        }
    };

    const handleReprocess = async (item) => {
        setFeedback({ type: '', text: '' });
        try {
            await api.post(`/esistafe/fixations/${item._id}/reprocess`);
            setFeedback({ type: 'success', text: 'Pedido de fixação reprocessado com sucesso.' });
            loadFixations();
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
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
                        A gestão de fixações de desconto faz parte do pacote Premium.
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
                    <h2 className="page-title">Fixações de Desconto</h2>
                    <p className="page-subtitle">
                        Gestão de fixações de desconto de crédito: confirmar sucesso (100), sincronizar, actualizar, cancelar ou reprocessar
                    </p>
                </div>
                <div className="table-actions">
                    <button type="button" className="btn btn-secondary" onClick={handleSyncGateway} disabled={syncing}>
                        <FiRefreshCw size={15} />
                        <span>{syncing ? 'A sincronizar...' : 'Sincronizar Gateway'}</span>
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={loadFixations}>
                        <FiRefreshCw size={15} />
                        <span>Actualizar</span>
                    </button>
                </div>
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
                                placeholder="Pesquisar por NUIT, nome ou referência..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>

                        <div className="tabs">
                            {[
                                { key: '', label: 'Todas' },
                                { key: 'PENDENTE', label: 'Pendentes' },
                                { key: '100', label: 'Sucesso (100)' },
                                { key: 'REJEITADO', label: 'Rejeitadas' },
                                { key: 'CANCELADO', label: 'Canceladas' },
                            ].map((t) => (
                                <button
                                    key={t.key}
                                    type="button"
                                    className={`tab-btn ${statusFilter === t.key ? 'active' : ''}`}
                                    onClick={() => setStatusFilter(t.key)}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>NUIT</th>
                                    <th>Cliente / Funcionário</th>
                                    <th>Referência Bancária</th>
                                    <th>Período</th>
                                    <th>Valor</th>
                                    <th>Operação</th>
                                    <th>Estado</th>
                                    <th>Acções</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={8} className="empty-state">A carregar...</td>
                                    </tr>
                                ) : items.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="empty-state">
                                            Nenhuma fixação de desconto encontrada.
                                        </td>
                                    </tr>
                                ) : (
                                    items.map((item) => {
                                        const st = normalizeFixationStatus(item);
                                        return (
                                            <tr key={item._id}>
                                                <td><code>{item.employeeNuit || '—'}</code></td>
                                                <td style={{ fontWeight: 600 }}>
                                                    {item.employeeName || item.client?.name || '—'}
                                                </td>
                                                <td>
                                                    <code>{item.bankReference}</code>
                                                    <div style={{ fontSize: 11, color: '#64748b' }}>{item.remarks}</div>
                                                </td>
                                                <td>
                                                    {item.startDate} → {item.endDate}
                                                </td>
                                                <td style={{ fontWeight: 600 }}>{formatCurrency(item.discountValue)}</td>
                                                <td>
                                                    <span className="badge badge-neutral">{item.operatingType}</span>
                                                </td>
                                                <td>
                                                    <span
                                                        className={`badge ${
                                                            st === '100'
                                                                ? 'badge-success'
                                                                : st === 'PENDENTE'
                                                                    ? 'badge-warning'
                                                                    : 'badge-danger'
                                                        }`}
                                                    >
                                                        {formatFixationStatus(st)}
                                                    </span>
                                                    {item.reason && (
                                                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>{item.reason}</div>
                                                    )}
                                                </td>
                                                <td>
                                                    <div className="table-actions">
                                                        {st === 'PENDENTE' && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-success btn-sm"
                                                                    onClick={() => handleConfirmSuccess(item)}
                                                                >
                                                                    <FiCheckCircle size={13} />
                                                                    <span>Confirmar</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-danger btn-sm"
                                                                    onClick={() => {
                                                                        setReasonModal({ type: 'reject', item });
                                                                        setReasonText('');
                                                                    }}
                                                                >
                                                                    <FiXCircle size={13} />
                                                                    <span>Rejeitar</span>
                                                                </button>
                                                            </>
                                                        )}
                                                        {(st === 'PENDENTE' || st === '100') && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-secondary btn-sm"
                                                                    onClick={() => {
                                                                        setEditTarget(item);
                                                                        setEditForm({
                                                                            startDate: item.startDate,
                                                                            endDate: item.endDate,
                                                                            discountValue: String(item.discountValue),
                                                                            remarks: 'Actualização do pedido de fixação',
                                                                        });
                                                                    }}
                                                                >
                                                                    <FiEdit3 size={13} />
                                                                    <span>Actualizar</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-warning btn-sm"
                                                                    onClick={() => {
                                                                        setReasonModal({ type: 'cancel', item });
                                                                        setReasonText('');
                                                                    }}
                                                                >
                                                                    <span>Cancelar</span>
                                                                </button>
                                                            </>
                                                        )}
                                                        {st !== 'PENDENTE' && st !== '100' && st !== 'CANCELADO' && !item.reprocessed && (
                                                            <button
                                                                type="button"
                                                                className="btn btn-primary btn-sm"
                                                                onClick={() => handleReprocess(item)}
                                                            >
                                                                <FiRotateCcw size={13} />
                                                                <span>Reprocessar</span>
                                                            </button>
                                                        )}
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
            </div>

            {editTarget && (
                <div className="modal-backdrop">
                    <div className="modal-card">
                        <div className="modal-header">
                            <h3 className="card-title">Actualizar Fixação — {editTarget.bankReference}</h3>
                        </div>
                        <div className="modal-body">
                            <div className="form-grid">
                                <div className="form-group">
                                    <label className="form-label">Data Início (MMYYYY)</label>
                                    <input
                                        className="form-input"
                                        value={editForm.startDate}
                                        onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })}
                                    />
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Data Fim (MMYYYY)</label>
                                    <input
                                        className="form-input"
                                        value={editForm.endDate}
                                        onChange={(e) => setEditForm({ ...editForm, endDate: e.target.value })}
                                    />
                                </div>
                                <div className="form-group full">
                                    <label className="form-label">Valor do Desconto (MT)</label>
                                    <input
                                        type="number"
                                        className="form-input"
                                        value={editForm.discountValue}
                                        onChange={(e) => setEditForm({ ...editForm, discountValue: e.target.value })}
                                    />
                                </div>
                                <div className="form-group full">
                                    <label className="form-label">Observações</label>
                                    <input
                                        className="form-input"
                                        value={editForm.remarks}
                                        onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })}
                                    />
                                </div>
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button type="button" className="btn btn-secondary" onClick={() => setEditTarget(null)}>
                                Fechar
                            </button>
                            <button type="button" className="btn btn-primary" onClick={handleSaveEdit}>
                                Guardar Actualização
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {reasonModal && (
                <div className="modal-backdrop">
                    <div className="modal-card">
                        <div className="modal-header">
                            <h3 className="card-title">
                                {reasonModal.type === 'cancel' ? 'Cancelar Fixação' : 'Rejeitar Fixação'} —{' '}
                                {reasonModal.item.bankReference}
                            </h3>
                        </div>
                        <div className="modal-body">
                            <div className="form-group">
                                <label className="form-label">Motivo *</label>
                                <textarea
                                    className="form-textarea"
                                    rows={3}
                                    value={reasonText}
                                    onChange={(e) => setReasonText(e.target.value)}
                                    placeholder="Descreva o motivo..."
                                />
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button type="button" className="btn btn-secondary" onClick={() => setReasonModal(null)}>
                                Fechar
                            </button>
                            <button type="button" className="btn btn-danger" onClick={handleReasonSubmit}>
                                Confirmar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </Layout>
    );
};

export default EsistafeFixationsList;
